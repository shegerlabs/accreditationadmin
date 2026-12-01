import {
	Action,
	AuditAction,
	AuditEntityType,
	type Prisma,
} from '@prisma/client'
import { startOfDay, startOfMonth, startOfWeek, subDays } from 'date-fns'
import { auditRequest } from '~/utils/audit.server'
import { getUserAccessibleStepInfo } from '~/utils/auth.server'
import { ISSUED_STATUSES, REPRINT_REMARK_PREFIX } from '~/utils/badge-status'
import {
	buildFilteredWhere,
	prisma,
	type FilterField,
	type SearchField,
} from '~/utils/db.server'
import { processParticipant } from '~/utils/workflow.server'

// The printer's list and its exports share these, so an export contains
// exactly the rows the list shows for the same URL.
export const printerSearchFields: SearchField[] = [
	'email',
	'organization',
	'registrationCode',
	'firstName',
	'familyName',
	{ tenant: 'name' },
	{ event: 'name' },
	{ participantType: 'name' },
	{ country: 'name' },
]

export const printerFilterFields: FilterField[] = [
	'participantTypeId',
	'countryId',
	'organization',
	{ field: 'attendClosedSession', isBoolean: true },
]

/**
 * Which participants a printer may see, narrowed by the list's Status and
 * First print / Reprint filters (the plain field filters and search are applied
 * by the caller).
 *
 * - `stepFilter`: everyone in the printer's reach, before any list filter.
 * - `prints`: for a "Printed" status, the latest print per person in the
 *   window, newest first; null otherwise.
 * - `where`: stepFilter plus the status and reprint filters.
 */
export async function printerRequestsScope(request: Request, userId: string) {
	// Step IDs and participant type IDs the user has access to via UserEventAccess
	const {
		stepIds: accessibleStepIds,
		participantTypeIds: accessibleParticipantTypeIds,
	} = await getUserAccessibleStepInfo(userId, ['printer'])

	const url = new URL(request.url)
	const statusFilter = parseStatusFilter(url.searchParams.get('status'))
	const reprintedFilter = url.searchParams.get('reprinted')

	// Show participants at printer steps OR already PRINTED participants from those steps
	// Also filter by participant type for defense-in-depth
	const stepFilter: Prisma.ParticipantWhereInput = {
		deletedAt: null,
		participantTypeId: { in: accessibleParticipantTypeIds },
		OR: [
			{ stepId: { in: accessibleStepIds } },
			{
				status: { in: [...ISSUED_STATUSES] },
				approvals: {
					some: { action: Action.PRINT, stepId: { in: accessibleStepIds } },
				},
			},
		],
	}

	// Printed: list the prints (in the window, if any), latest first, one row
	// per person. With a window, First print / Reprint is about those prints;
	// otherwise it's about the badge (reprinted at some point or not).
	const window = statusFilter.kind === 'printed' ? statusFilter.window : null
	const prints =
		statusFilter.kind === 'printed'
			? await prisma.approval.findMany({
					where: {
						action: Action.PRINT,
						stepId: { in: accessibleStepIds },
						...(window && { createdAt: window }),
						...(window &&
							reprintedFilter === 'yes' && {
								remarks: { startsWith: REPRINT_REMARK_PREFIX },
							}),
						...(window &&
							reprintedFilter === 'no' && {
								NOT: { remarks: { startsWith: REPRINT_REMARK_PREFIX } },
							}),
					},
					orderBy: { createdAt: 'desc' },
					distinct: ['participantId'],
					select: {
						participantId: true,
						createdAt: true,
						remarks: true,
						user: { select: { name: true, username: true } },
					},
				})
			: null

	const conditions: Prisma.ParticipantWhereInput[] = [stepFilter]
	if (statusFilter.kind === 'awaiting') {
		// Bypassed people at a print step are waiting to be printed too.
		conditions.push({
			stepId: { in: accessibleStepIds },
			status: { notIn: [...ISSUED_STATUSES] },
		})
	}
	if (prints) {
		conditions.push({
			status: { in: [...ISSUED_STATUSES] },
			id: { in: prints.map(a => a.participantId) },
		})
	}
	if (!window) {
		if (reprintedFilter === 'no') conditions.push({ reprintCount: 0 })
		if (reprintedFilter === 'yes') conditions.push({ reprintCount: { gt: 0 } })
	}

	const where: Prisma.ParticipantWhereInput = { AND: conditions }
	return { stepFilter, prints, where }
}

/**
 * The participants a printer's export link covers: everything their list shows
 * for the same search and filters, across all pages.
 */
export async function printerExportWhere(
	request: Request,
	userId: string,
): Promise<Prisma.ParticipantWhereInput> {
	const { where } = await printerRequestsScope(request, userId)
	return buildFilteredWhere({
		url: new URL(request.url),
		searchFields: printerSearchFields,
		filterFields: printerFilterFields,
		where,
	})
}

export const EXPORT_PRINT_REMARK = 'Exported for printing'

// For events whose badges are printed elsewhere from the printer's export,
// exporting counts as printing. A download can't do the marking itself: the
// server never learns whether the browser saved the file or the printer
// cancelled the save. So the download only reports what is at stake (the
// headers below), the page asks the printer once the file has arrived, and
// only their yes marks anyone (`markExportedAsPrinted`).
export const EXPORTED_AT_HEADER = 'x-exported-at'
export const AWAITING_PRINT_HEADER = 'x-awaiting-print'

/** Which of these participants an export by this printer would mark. */
async function exportedAwaitingPrintWhere(
	userId: string,
	where: Prisma.ParticipantWhereInput,
): Promise<Prisma.ParticipantWhereInput> {
	const { stepIds } = await getUserAccessibleStepInfo(userId, ['printer'])
	return {
		AND: [
			where,
			{
				deletedAt: null,
				stepId: { in: stepIds },
				status: { notIn: [...ISSUED_STATUSES] },
				// A print step with nothing after it can't move anyone on; printing
				// there would only pile up a PRINT approval on every export.
				step: { nextStepId: { not: null } },
			},
		],
	}
}

/**
 * Headers for a printer's export file: when its participants were read
 * (`exportedAt`, taken before the read) and how many of them are awaiting
 * print, for the page to ask about.
 */
export async function printConfirmationHeaders(
	userId: string,
	participantIds: string[],
	exportedAt: Date,
) {
	const awaiting = await prisma.participant.count({
		where: await exportedAwaitingPrintWhere(userId, {
			id: { in: participantIds },
		}),
	})
	return {
		[EXPORTED_AT_HEADER]: exportedAt.toISOString(),
		[AWAITING_PRINT_HEADER]: String(awaiting),
	}
}

/**
 * Marks the participants of an export the printer has confirmed. `where` is
 * the export's own scope and `exportedAt` when its file was made. Those still
 * awaiting print at one of this printer's steps are moved on exactly as the
 * Print button would (PRINT approval, status PRINTED, "badge ready" email).
 * Everyone else in the file (already printed, archived) is left alone.
 * Anyone changed since the file was made is skipped: they may have reached
 * the print step afterwards, and so not be in the file at all. They stay
 * awaiting print for the next export. Returns how many were marked;
 * `undoExportPrints` reverses it.
 */
export async function markExportedAsPrinted(
	request: Request,
	userId: string,
	where: Prisma.ParticipantWhereInput,
	exportedAt: Date,
) {
	const awaiting = await prisma.participant.findMany({
		where: await exportedAwaitingPrintWhere(userId, {
			AND: [where, { updatedAt: { lte: exportedAt } }],
		}),
		select: { id: true, stepId: true, status: true },
	})

	const marked: string[] = []
	for (const participant of awaiting) {
		try {
			await processParticipant(
				participant.id,
				userId,
				Action.PRINT,
				EXPORT_PRINT_REMARK,
				{
					expectedStepId: participant.stepId,
					expectedStatus: participant.status,
				},
			)
			marked.push(participant.id)
		} catch (error) {
			// 409: someone else handled this participant in the meantime. Anything
			// else is logged; neither should cost the printer their download.
			if (!(error instanceof Response && error.status === 409)) {
				console.error(
					`Export: could not mark participant ${participant.id} as printed`,
					error,
				)
			}
		}
	}

	if (marked.length > 0) {
		await auditRequest({
			request,
			action: AuditAction.PRINT,
			entityType: AuditEntityType.PARTICIPANT,
			description: `Marked ${marked.length} exported participants as printed`,
			userId,
			metadata: { participantIds: marked },
		})
	}

	return marked.length
}

/**
 * Of the participants matching `where`, those whose export can be undone by
 * this printer: still PRINTED, exactly where the export left them, and the
 * export is the last thing that happened to them. A badge printed with the
 * Print button, reprinted, archived or moved on since is never included.
 */
export async function findUndoableExports(
	where: Prisma.ParticipantWhereInput,
	userId: string,
) {
	const { stepIds } = await getUserAccessibleStepInfo(userId, ['printer'])
	const candidates = await prisma.participant.findMany({
		where: {
			AND: [
				where,
				{
					deletedAt: null,
					status: 'PRINTED',
					approvals: {
						some: {
							action: Action.PRINT,
							remarks: EXPORT_PRINT_REMARK,
							stepId: { in: stepIds },
						},
					},
				},
			],
		},
		select: {
			id: true,
			stepId: true,
			approvals: {
				orderBy: { createdAt: 'desc' },
				take: 2,
				select: {
					id: true,
					action: true,
					remarks: true,
					stepId: true,
					step: { select: { nextStepId: true, retiredAt: true } },
				},
			},
		},
	})

	return candidates.flatMap(participant => {
		const [last, before] = participant.approvals
		const undoable =
			last?.action === Action.PRINT &&
			last.remarks === EXPORT_PRINT_REMARK &&
			stepIds.includes(last.stepId) &&
			last.step.retiredAt === null &&
			last.step.nextStepId === participant.stepId
		if (!undoable) return []
		return [
			{
				id: participant.id,
				printedStepId: participant.stepId,
				approvalId: last.id,
				printStepId: last.stepId,
				// Bypassed people were waiting at the print step as BYPASSED.
				previousStatus:
					before?.action === Action.BYPASS
						? ('BYPASSED' as const)
						: ('INPROGRESS' as const),
			},
		]
	})
}

/**
 * Puts accidentally exported participants back to awaiting print: back on the
 * print step with the status they had, and the export's PRINT approval removed
 * so their history reads as if it never happened (the audit log keeps the
 * record). The "badge ready" email already sent cannot be recalled.
 * Returns how many were put back.
 */
export async function undoExportPrints(
	request: Request,
	userId: string,
	where: Prisma.ParticipantWhereInput,
) {
	const undoable = await findUndoableExports(where, userId)
	const undone: string[] = []

	for (const item of undoable) {
		const done = await prisma.$transaction(async tx => {
			// Only if nobody has touched the participant since we read it.
			const { count } = await tx.participant.updateMany({
				where: { id: item.id, stepId: item.printedStepId, status: 'PRINTED' },
				data: { stepId: item.printStepId, status: item.previousStatus },
			})
			if (count === 0) return false
			await tx.approval.delete({ where: { id: item.approvalId } })
			return true
		})
		if (done) undone.push(item.id)
	}

	if (undone.length > 0) {
		await auditRequest({
			request,
			action: AuditAction.UPDATE,
			entityType: AuditEntityType.PARTICIPANT,
			description: `Undid export for ${undone.length} participants: back to awaiting print`,
			userId,
			metadata: { participantIds: undone },
		})
	}

	return undone.length
}

/**
 * The Status filter: awaiting print, or printed in a window (null for any
 * time). With no status the list shows those awaiting print, the printer's
 * work in hand; `any` (the filter's "All") shows everyone. It can't be `all`:
 * the search bar drops that value from the URL, which would land back on the
 * default. Old all / INPROGRESS / BYPASSED / PRINTED and printed-in-a-window
 * links still work.
 */
function parseStatusFilter(
	value: string | null,
):
	| { kind: 'all' }
	| { kind: 'awaiting' }
	| { kind: 'printed'; window: { gte: Date; lt?: Date } | null } {
	const today = startOfDay(new Date())
	switch (value) {
		case null:
		case '':
		case 'awaiting':
		case 'INPROGRESS':
		case 'BYPASSED':
			return { kind: 'awaiting' }
		case 'printed':
		case 'PRINTED':
			return { kind: 'printed', window: null }
		case 'printed-today':
			return { kind: 'printed', window: { gte: today } }
		case 'printed-yesterday':
			return { kind: 'printed', window: { gte: subDays(today, 1), lt: today } }
		case 'printed-week':
			return {
				kind: 'printed',
				window: { gte: startOfWeek(today, { weekStartsOn: 1 }) },
			}
		case 'printed-month':
			return { kind: 'printed', window: { gte: startOfMonth(today) } }
		default:
			return { kind: 'all' }
	}
}
