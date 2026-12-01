import { LoaderFunctionArgs } from '@remix-run/node'
import { requireUserWithRoles } from '~/utils/auth.server'
import { screeningExportResponse } from '~/utils/participant-export-responses.server'
import {
	printConfirmationHeaders,
	printerExportWhere,
} from '~/utils/printer-requests.server'

export async function loader({ request }: LoaderFunctionArgs) {
	const user = await requireUserWithRoles(request, ['printer'])
	const exportedAt = new Date()
	// SECURITY: only the participants this printer's own list shows.
	return screeningExportResponse({
		request,
		where: await printerExportWhere(request, user.id),
		userId: user.id,
		listPath: '/printer/requests',
		// Downloading marks nobody: the page asks once the file has arrived.
		fileHeaders: ids => printConfirmationHeaders(user.id, ids, exportedAt),
	})
}
