import { json, type LoaderFunctionArgs } from '@remix-run/node'
import { useLoaderData } from '@remix-run/react'
import { ExportPreview } from '~/components/export-preview'
import { requireUserWithRoles } from '~/utils/auth.server'
import { getExportParticipants } from '~/utils/participant-export.server'
import { printerExportWhere } from '~/utils/printer-requests.server'
import {
	PREVIEW_ROWS,
	previewScreeningList,
} from '~/utils/screening-export.server'

// Looking is not exporting: nobody is marked as printed here.
export async function loader({ request }: LoaderFunctionArgs) {
	const user = await requireUserWithRoles(request, ['printer'])
	// SECURITY: only the participants this printer's own list shows.
	const participants = await getExportParticipants(
		await printerExportWhere(request, user.id),
	)
	return json(previewScreeningList(participants, PREVIEW_ROWS))
}

export default function ExportPreviewRoute() {
	return (
		<ExportPreview
			preview={useLoaderData<typeof loader>()}
			downloadPath="/printer/resources/participants-screening"
			listPath="/printer/requests"
			warning="Nothing has changed yet. Downloading marks the participants awaiting print in the file as Printed and emails them that their badge is ready."
		/>
	)
}
