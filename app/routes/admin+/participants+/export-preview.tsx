import { json, type LoaderFunctionArgs } from '@remix-run/node'
import { useLoaderData } from '@remix-run/react'
import { ExportPreview } from '~/components/export-preview'
import { getTenantFilter, requireAdminAccess } from '~/utils/auth.server'
import { getExportParticipants } from '~/utils/participant-export.server'
import { participantExportWhere } from '~/utils/participant-filters.server'
import {
	PREVIEW_ROWS,
	previewScreeningList,
} from '~/utils/screening-export.server'

export async function loader({ request }: LoaderFunctionArgs) {
	const user = await requireAdminAccess(request)
	// SECURITY: the same participants the export itself would contain.
	const participants = await getExportParticipants(
		participantExportWhere(request, getTenantFilter(user)),
	)
	return json(previewScreeningList(participants, PREVIEW_ROWS))
}

export default function ExportPreviewRoute() {
	return (
		<ExportPreview
			preview={useLoaderData<typeof loader>()}
			downloadPath="/admin/resources/participants-screening"
			listPath="/admin/participants"
		/>
	)
}
