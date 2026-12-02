import { AuditAction, AuditEntityType, type Prisma } from '@prisma/client'
import archiver from 'archiver'
import { PassThrough } from 'stream'
import { auditRequest } from '~/utils/audit.server'
import { prisma } from '~/utils/db.server'
import {
	backToParticipantList,
	exportFileDate,
	getExportParticipants,
	getExportPhotos,
} from '~/utils/participant-export.server'
import {
	createScreeningWorkbook,
	createScreeningWorkbooks,
	screeningFileBase,
} from '~/utils/screening-export.server'
import { getFile } from '~/utils/storage.server'
import { createVipDocument } from '~/utils/vip-export.server'

/**
 * The downloads behind the Export menus. The caller has already authenticated
 * the user and decided which participants they may export (`where`); `listPath`
 * is the list to return to, with a toast, when there is nothing to send.
 */
type ExportArgs = {
	request: Request
	where: Prisma.ParticipantWhereInput
	userId: string
	listPath: string
	/**
	 * Extra response headers for a file that is ready to send, given the
	 * participants it contains. Not run when the export is refused or empty.
	 */
	fileHeaders?: (participantIds: string[]) => Promise<Record<string, string>>
}

const NOTHING_TO_EXPORT = {
	title: 'Nothing to export',
	description: 'No participants match the current search and filters.',
}

// Each Word row embeds a photo, so the document is built in memory. Past this
// many rows, ask for a narrower filter instead of risking a slow, huge download.
const VIP_MAX_ROWS = 500

function zipResponse(
	archive: archiver.Archiver,
	filename: string,
	extraHeaders: Record<string, string> = {},
) {
	const passThrough = new PassThrough()
	archive.on('error', err => {
		console.error('Archive error:', err)
		passThrough.destroy(err)
	})
	archive.pipe(passThrough)
	return new Response(passThrough as unknown as ReadableStream, {
		headers: {
			...extraHeaders,
			'content-type': 'application/zip',
			'content-disposition': `attachment; filename="${filename}"`,
		},
	})
}

/**
 * Whether the export link carries no search, filter or ticked rows, so the
 * file is the whole list. Anything in the query string narrows the list,
 * except paging, the download's own `files` option and the filters' "show
 * everything" values (the printer's Status filter spells its one `any`).
 */
function isUnfiltered(url: URL) {
	const notFilters = ['files', 'page', 'pageSize']
	return [...url.searchParams].every(
		([name, value]) =>
			notFilters.includes(name) ||
			value === '' ||
			value === 'all' ||
			(name === 'status' && value === 'any') ||
			(name === 'deleted' && value === 'active'),
	)
}

/**
 * The screening list as Excel. `?files=separate` gives a ZIP with one workbook
 * per participant type instead of one workbook with everyone on a single sheet.
 */
export async function screeningExportResponse({
	request,
	where,
	userId,
	listPath,
	fileHeaders,
}: ExportArgs) {
	const participants = await getExportParticipants(where)
	if (participants.length === 0) {
		return backToParticipantList(request, NOTHING_TO_EXPORT, listPath)
	}

	const url = new URL(request.url)
	const separate = url.searchParams.get('files') === 'separate'
	const fileBase = `${isUnfiltered(url) ? 'All' : screeningFileBase(participants)}_${exportFileDate()}`

	if (separate) {
		const files = await createScreeningWorkbooks(participants)

		await auditRequest({
			request,
			action: AuditAction.EXPORT,
			entityType: AuditEntityType.PARTICIPANT,
			description: `Exported ${participants.length} participants to the screening list (${files.length} Excel files)`,
			userId,
		})

		const archive = archiver('zip', { zlib: { level: 5 } })
		const response = zipResponse(
			archive,
			`${fileBase}.zip`,
			await fileHeaders?.(participants.map(p => p.id)),
		)
		for (const file of files) archive.append(file.content, { name: file.name })
		void archive.finalize()
		return response
	}

	const workbook = await createScreeningWorkbook(participants)

	await auditRequest({
		request,
		action: AuditAction.EXPORT,
		entityType: AuditEntityType.PARTICIPANT,
		description: `Exported ${participants.length} participants to the screening list (Excel)`,
		userId,
	})

	return new Response(workbook, {
		headers: {
			...(await fileHeaders?.(participants.map(p => p.id))),
			'content-type':
				'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
			'content-disposition': `attachment; filename="${fileBase}.xlsx"`,
		},
	})
}

/** The VIP processing list as Word, one row per participant with a photo. */
export async function vipExportResponse({
	request,
	where,
	userId,
	listPath,
	fileHeaders,
}: ExportArgs) {
	const participants = await getExportParticipants(where)
	if (participants.length === 0) {
		return backToParticipantList(request, NOTHING_TO_EXPORT, listPath)
	}
	if (participants.length > VIP_MAX_ROWS) {
		return backToParticipantList(
			request,
			{
				title: 'Too many participants for the Word list',
				description: `The current filters match ${participants.length} participants, and the Word list with photos is limited to ${VIP_MAX_ROWS}. Narrow the filters (for example by participant type), then export again.`,
			},
			listPath,
		)
	}

	const photos = await getExportPhotos(participants)
	const document = await createVipDocument(participants, photos)

	await auditRequest({
		request,
		action: AuditAction.EXPORT,
		entityType: AuditEntityType.PARTICIPANT,
		description: `Exported ${participants.length} participants to the VIP processing list (Word)`,
		userId,
	})

	return new Response(document, {
		headers: {
			...(await fileHeaders?.(participants.map(p => p.id))),
			'content-type':
				'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
			'content-disposition': `attachment; filename="vip-list_${exportFileDate()}.docx"`,
		},
	})
}

/** The participants' photos as a ZIP, in a folder per nationality. */
export async function photosExportResponse({
	request,
	where,
	userId,
	listPath,
	fileHeaders,
}: ExportArgs) {
	const photos = await prisma.participantDocument.findMany({
		where: { documentType: 'PHOTO', participant: where },
		select: {
			id: true,
			fileName: true,
			extension: true,
			participantId: true,
			participant: {
				select: {
					firstName: true,
					familyName: true,
					country: { select: { name: true } },
					nationality: { select: { name: true } },
				},
			},
		},
	})

	if (photos.length === 0) {
		return backToParticipantList(
			request,
			{
				title: 'No photos to download',
				description:
					'None of the participants matching the current filters have a photo.',
			},
			listPath,
		)
	}

	await auditRequest({
		request,
		action: AuditAction.EXPORT,
		entityType: AuditEntityType.PARTICIPANT,
		description: `Exported ${photos.length} participant photos (ZIP)`,
		userId,
	})

	// Named after the filters in use, e.g. photos_printed_type_2026-11-30.zip
	const { searchParams } = new URL(request.url)
	const filterParts: string[] = []
	const used = (name: string) => (searchParams.get(name) ?? 'all') !== 'all'
	if (used('countryId')) filterParts.push('country')
	if (used('status'))
		filterParts.push(searchParams.get('status')!.toLowerCase())
	if (used('participantTypeId')) filterParts.push('type')
	const filterSuffix = filterParts.length > 0 ? `_${filterParts.join('_')}` : ''

	const archive = archiver('zip', { zlib: { level: 5 } })
	const response = zipResponse(
		archive,
		`photos${filterSuffix}_${exportFileDate()}.zip`,
		await fileHeaders?.([...new Set(photos.map(photo => photo.participantId))]),
	)

	for (const photo of photos) {
		try {
			const blob = await getFile({
				containerName: 'accreditation',
				fileName: `participants/${photo.participantId}/${photo.fileName}.${photo.extension}`,
			})
			const folderName = (
				photo.participant.nationality?.name ??
				photo.participant.country?.name ??
				'UNKNOWN'
			)
				.replace(/[^a-zA-Z0-9\s-]/g, '')
				.replace(/\s+/g, '_')
			const safeName =
				`${photo.participant.firstName} ${photo.participant.familyName}`.replace(
					/[^a-zA-Z0-9\s-]/g,
					'',
				)
			archive.append(blob, {
				name: `${folderName}/${safeName}.${photo.extension}`,
			})
		} catch (error) {
			console.error(`Failed to add photo ${photo.id} to archive:`, error)
		}
	}
	void archive.finalize()

	return response
}
