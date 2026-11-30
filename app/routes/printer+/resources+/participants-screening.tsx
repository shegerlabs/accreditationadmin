import { LoaderFunctionArgs } from '@remix-run/node'
import { requireUserWithRoles } from '~/utils/auth.server'
import { screeningExportResponse } from '~/utils/participant-export-responses.server'
import {
	markExportedAsPrinted,
	printerExportWhere,
} from '~/utils/printer-requests.server'

export async function loader({ request }: LoaderFunctionArgs) {
	const user = await requireUserWithRoles(request, ['printer'])
	// SECURITY: only the participants this printer's own list shows.
	return screeningExportResponse({
		request,
		where: await printerExportWhere(request, user.id),
		userId: user.id,
		listPath: '/printer/requests',
		// Badges are printed elsewhere from this file, so exporting is printing.
		onExported: ids => markExportedAsPrinted(request, user.id, ids),
	})
}
