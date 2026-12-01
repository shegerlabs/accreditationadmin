import { parseWithZod } from '@conform-to/zod'
import { AuditAction, AuditEntityType, type Prisma } from '@prisma/client'
import { json } from '@remix-run/node'
import { auditRequest } from './audit.server'
import { prisma } from './db.server'
import { invariantResponse } from './misc'
import { jobTitleChoices, ParticipantInfoSchema } from './participant-info'
import { redirectWithToast } from './toast.server'

const infoSelect = {
	id: true,
	tenantId: true,
	eventId: true,
	gender: true,
	titleId: true,
	firstName: true,
	familyName: true,
	dateOfBirth: true,
	nationalityId: true,
	identityDocumentType: true,
	passportNumber: true,
	passportExpiry: true,
	countryOfIssueId: true,
	organization: true,
	jobTitle: true,
	countryId: true,
	city: true,
	email: true,
	telephone: true,
	participantType: { select: { name: true } },
} satisfies Prisma.ParticipantSelect

const FIELD_LABELS = {
	gender: 'Gender',
	titleId: 'Title',
	firstName: 'First Name',
	familyName: 'Family Name',
	dateOfBirth: 'Date of Birth',
	nationalityId: 'Nationality',
	identityDocumentType: 'ID Type',
	passportNumber: 'ID/Passport Number',
	passportExpiry: 'Passport Expiry',
	countryOfIssueId: 'Country of Issue',
	organization: 'Organization',
	jobTitle: 'Job Title',
	countryId: 'Country',
	city: 'City',
	email: 'Email',
	telephone: 'Phone Number',
} as const

type InfoField = keyof typeof FIELD_LABELS

// Issuing organisations (African Union, United Nations) are offered only as a
// country of issue.
async function loadOptions() {
	const [titles, all] = await Promise.all([
		prisma.title.findMany({
			select: { id: true, name: true },
			orderBy: { name: 'asc' },
		}),
		prisma.country.findMany({
			select: { id: true, name: true, code: true, issuerOnly: true },
			orderBy: { name: 'asc' },
		}),
	])
	const option = ({ id, name }: (typeof all)[number]) => ({ id, name })
	return {
		titles,
		countries: all.filter(country => !country.issuerOnly).map(option),
		issuingCountries: all.map(option),
		southAfricaId: all.find(c => c.code === 'ZA' && !c.issuerOnly)?.id ?? null,
	}
}

/**
 * Loader half of the "edit participant info" dialog. `where` carries the
 * caller's access rule (validators pass their step filter); a participant
 * outside it is reported with `deniedStatus`.
 */
export async function loadParticipantInfo(
	where: Prisma.ParticipantWhereInput,
	deniedStatus: 403 | 404,
) {
	const participant = await prisma.participant.findFirst({
		where,
		select: infoSelect,
	})
	invariantResponse(
		participant,
		deniedStatus === 403 ? 'Access denied' : 'Participant not found',
		{ status: deniedStatus },
	)

	const { titles, countries, issuingCountries } = await loadOptions()
	return {
		participant,
		titles,
		countries,
		issuingCountries,
		jobTitles: jobTitleChoices(
			participant.participantType.name,
			participant.jobTitle,
		),
	}
}

/**
 * Action half: validates, checks the per-event uniqueness of the document
 * number and email, saves, and writes an audit entry listing what changed.
 */
export async function saveParticipantInfo({
	request,
	formData,
	where,
	deniedStatus,
	userId,
	redirectTo,
}: {
	request: Request
	formData: FormData
	where: Prisma.ParticipantWhereInput
	deniedStatus: 403 | 404
	userId: string
	redirectTo: string
}) {
	const participant = await prisma.participant.findFirst({
		where,
		select: infoSelect,
	})
	invariantResponse(
		participant,
		deniedStatus === 403 ? 'Access denied' : 'Participant not found',
		{ status: deniedStatus },
	)

	const submission = parseWithZod(formData, { schema: ParticipantInfoSchema })
	if (submission.status !== 'success') {
		return json(
			{ result: submission.reply() },
			{ status: submission.status === 'error' ? 400 : 200 },
		)
	}

	const jobTitles = jobTitleChoices(
		participant.participantType.name,
		participant.jobTitle,
	)
	if (jobTitles && !jobTitles.includes(submission.value.jobTitle ?? '')) {
		return json(
			{
				result: submission.reply({
					fieldErrors: { jobTitle: ['Choose a job title from the list.'] },
				}),
			},
			{ status: 400 },
		)
	}

	const { titles, issuingCountries, southAfricaId } = await loadOptions()

	const value = submission.value
	const next = {
		...value,
		// Keep the stored casing when the choice itself did not change, so an
		// untouched "Male" is not rewritten and audited as a change to "MALE".
		gender:
			participant.gender.toUpperCase() === value.gender
				? participant.gender
				: value.gender,
		// A national ID has no expiry; drop whatever the passport had.
		passportExpiry:
			value.identityDocumentType === 'PASSPORT'
				? (value.passportExpiry ?? null)
				: null,
		// A national ID is only accepted from South Africans.
		countryOfIssueId:
			value.identityDocumentType === 'PASSPORT'
				? (value.countryOfIssueId ?? null)
				: southAfricaId,
		email: value.email ?? null,
		telephone: value.telephone ?? null,
	}

	const sameEvent = {
		tenantId: participant.tenantId,
		eventId: participant.eventId,
		id: { not: participant.id },
	}

	// The unique index covers trashed participants too, so they are not
	// filtered out here.
	if (next.passportNumber !== participant.passportNumber) {
		const clash = await prisma.participant.findFirst({
			where: { ...sameEvent, passportNumber: next.passportNumber },
			select: { deletedAt: true },
		})
		if (clash) {
			return json(
				{
					result: submission.reply({
						fieldErrors: {
							passportNumber: [
								clash.deletedAt
									? 'A participant in the trash already has this number for this event.'
									: 'Another participant in this event already has this number.',
							],
						},
					}),
				},
				{ status: 400 },
			)
		}
	}

	if (next.email && next.email !== participant.email) {
		const clash = await prisma.participant.findFirst({
			where: { ...sameEvent, email: next.email, deletedAt: null },
			select: { id: true },
		})
		if (clash) {
			return json(
				{
					result: submission.reply({
						fieldErrors: {
							email: [
								'Another participant in this event already has this email.',
							],
						},
					}),
				},
				{ status: 400 },
			)
		}
	}

	const changed = (Object.keys(FIELD_LABELS) as InfoField[]).filter(
		field => !isSame(participant[field], next[field]),
	)

	if (changed.length === 0) {
		return redirectWithToast(redirectTo, {
			type: 'message',
			title: 'No Changes',
			description: 'The participant details were already up to date.',
		})
	}

	await prisma.participant.update({
		where: { id: participant.id },
		data: next,
	})

	const names = new Map(
		[...titles, ...issuingCountries].map(option => [option.id, option.name]),
	)
	const display = (field: InfoField, raw: unknown) => {
		if (raw == null) return null
		if (raw instanceof Date) return raw.toISOString().slice(0, 10)
		if (
			field === 'titleId' ||
			field === 'nationalityId' ||
			field === 'countryId' ||
			field === 'countryOfIssueId'
		) {
			return names.get(String(raw)) ?? String(raw)
		}
		return String(raw)
	}

	await auditRequest({
		request,
		action: AuditAction.UPDATE,
		entityType: AuditEntityType.PARTICIPANT,
		entityId: participant.id,
		description: `Participant details updated: ${changed
			.map(field => FIELD_LABELS[field])
			.join(', ')}`,
		userId,
		tenantId: participant.tenantId,
		metadata: {
			changes: Object.fromEntries(
				changed.map(field => [
					FIELD_LABELS[field],
					{
						from: display(field, participant[field]),
						to: display(field, next[field]),
					},
				]),
			),
		},
	})

	return redirectWithToast(redirectTo, {
		type: 'success',
		title: 'Details Updated',
		description: 'Participant details have been updated successfully.',
	})
}

function isSame(a: unknown, b: unknown) {
	if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime()
	return (a ?? null) === (b ?? null)
}
