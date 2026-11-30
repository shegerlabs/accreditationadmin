import { LoaderFunctionArgs } from '@remix-run/node'
import { getTenantFilter, requireAdminAccess } from '~/utils/auth.server'
import { screeningExportResponse } from '~/utils/participant-export-responses.server'
import { participantExportWhere } from '~/utils/participant-filters.server'

export async function loader({ request }: LoaderFunctionArgs) {
	const user = await requireAdminAccess(request)
	// SECURITY: the same participants the list shows, limited to the user's
	// tenant (global admins see every tenant).
	return screeningExportResponse({
		request,
		where: participantExportWhere(request, getTenantFilter(user)),
		userId: user.id,
		listPath: '/admin/participants',
	})
}
