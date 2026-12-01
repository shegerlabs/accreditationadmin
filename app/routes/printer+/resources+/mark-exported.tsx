import { type ActionFunctionArgs, json } from '@remix-run/node'
import { requireUserWithRoles } from '~/utils/auth.server'
import { validateCSRF } from '~/utils/csrf.server'
import { checkHoneypot } from '~/utils/honeypot.server'
import {
	markExportedAsPrinted,
	printerExportWhere,
} from '~/utils/printer-requests.server'
import { createToastHeaders } from '~/utils/toast.server'

// The printer's yes to "mark them as printed?" after an export has arrived.
// `query` is the export link's query string and `exportedAt` the time its
// file was made, so this marks the people in that file and nobody else.
export async function action({ request }: ActionFunctionArgs) {
	const user = await requireUserWithRoles(request, ['printer'])
	const formData = await request.formData()
	checkHoneypot(formData)
	await validateCSRF(formData, request.headers)

	const exportedAt = new Date(String(formData.get('exportedAt')))
	if (Number.isNaN(exportedAt.getTime())) {
		throw new Response('Invalid export time', { status: 400 })
	}

	// SECURITY: only the participants this printer's own list shows.
	const exportUrl = new URL(
		`/printer/requests?${String(formData.get('query') ?? '')}`,
		request.url,
	)
	const where = await printerExportWhere(new Request(exportUrl), user.id)
	const marked = await markExportedAsPrinted(
		request,
		user.id,
		// The photos ZIP only holds people who have a photo.
		formData.get('kind') === 'photos'
			? { AND: [where, { documents: { some: { documentType: 'PHOTO' } } }] }
			: where,
		exportedAt,
	)

	return json(
		{ marked },
		{
			headers: await createToastHeaders(
				marked > 0
					? {
							type: 'success',
							title: 'Marked as printed',
							description: `${marked} ${marked === 1 ? 'participant is' : 'participants are'} now Printed.`,
						}
					: {
							type: 'message',
							title: 'Nobody was marked',
							description:
								'The participants in the file were no longer awaiting print.',
						},
			),
		},
	)
}
