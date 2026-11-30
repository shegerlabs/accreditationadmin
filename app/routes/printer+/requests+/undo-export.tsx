import { ActionFunctionArgs, json, LoaderFunctionArgs } from '@remix-run/node'
import {
	Form,
	useLoaderData,
	useNavigate,
	useNavigation,
} from '@remix-run/react'
import { Undo2 } from 'lucide-react'
import { AuthenticityTokenInput } from 'remix-utils/csrf/react'
import { HoneypotInputs } from 'remix-utils/honeypot/react'
import { Button } from '~/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '~/components/ui/dialog'
import { StatusButton } from '~/components/ui/status-button'
import { requireUserWithRoles } from '~/utils/auth.server'
import { validateCSRF } from '~/utils/csrf.server'
import { checkHoneypot } from '~/utils/honeypot.server'
import {
	findUndoableExports,
	printerExportWhere,
	undoExportPrints,
} from '~/utils/printer-requests.server'
import { redirectWithToast } from '~/utils/toast.server'

// Puts participants an export marked as Printed back to awaiting print.
// With ?participantId it is that one person (from their page); otherwise it is
// everyone matching the list's current search and filters.
async function undoScope(request: Request, userId: string) {
	const url = new URL(request.url)
	const participantId = url.searchParams.get('participantId')
	const listParams = new URLSearchParams(url.searchParams)
	listParams.delete('participantId')
	const listSearch = listParams.size ? `?${listParams}` : ''
	return {
		participantId,
		where: participantId
			? { id: participantId }
			: await printerExportWhere(request, userId),
		backTo: participantId
			? `/printer/requests/${participantId}${listSearch}`
			: `/printer/requests${listSearch}`,
	}
}

export async function loader({ request }: LoaderFunctionArgs) {
	const user = await requireUserWithRoles(request, ['printer'])
	const { participantId, where, backTo } = await undoScope(request, user.id)
	const undoable = await findUndoableExports(where, user.id)
	return json({ count: undoable.length, single: !!participantId, backTo })
}

export async function action({ request }: ActionFunctionArgs) {
	const user = await requireUserWithRoles(request, ['printer'])
	const formData = await request.formData()
	checkHoneypot(formData)
	await validateCSRF(formData, request.headers)

	const { where, backTo } = await undoScope(request, user.id)
	const count = await undoExportPrints(request, user.id, where)

	return redirectWithToast(
		backTo,
		count > 0
			? {
					type: 'success',
					title: 'Export undone',
					description: `${count} ${count === 1 ? 'participant is' : 'participants are'} back to awaiting print.`,
				}
			: {
					type: 'message',
					title: 'Nothing to undo',
					description: 'No exported participants could be put back.',
				},
	)
}

export default function UndoExportDialog() {
	const { count, single, backTo } = useLoaderData<typeof loader>()
	const navigate = useNavigate()
	const navigation = useNavigation()
	const isSubmitting = navigation.state === 'submitting'
	const close = () => navigate(backTo)

	return (
		<Dialog open={true} onOpenChange={close}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-orange-100">
						<Undo2 className="h-6 w-6 text-orange-600" />
					</div>
					<DialogTitle className="text-center">Undo export</DialogTitle>
					<DialogDescription className="text-center">
						{count === 0
							? single
								? 'This participant was not marked as Printed by an export, or something has happened to them since.'
								: 'Nobody in the current list was marked as Printed by an export. Set the Status filter to the exported batch (for example "Printed today") and try again.'
							: single
								? 'This participant was marked as Printed by an export. Put them back to awaiting print?'
								: `${count} ${count === 1 ? 'participant' : 'participants'} in the current list ${count === 1 ? 'was' : 'were'} marked as Printed by an export. Put ${count === 1 ? 'them' : 'all of them'} back to awaiting print?`}
					</DialogDescription>
				</DialogHeader>
				{count > 0 && (
					<p className="text-center text-sm text-muted-foreground">
						The &quot;badge ready&quot; email already sent cannot be recalled,
						and another one is sent when they are exported or printed again.
						Badges printed with the Print button are not affected.
					</p>
				)}
				<Form method="POST">
					<AuthenticityTokenInput />
					<HoneypotInputs />
					<DialogFooter className="gap-2 sm:gap-0">
						<Button
							type="button"
							variant="outline"
							onClick={close}
							disabled={isSubmitting}
						>
							{count > 0 ? 'Cancel' : 'Close'}
						</Button>
						{count > 0 && (
							<StatusButton
								type="submit"
								status={isSubmitting ? 'pending' : 'idle'}
								disabled={isSubmitting}
							>
								Back to awaiting print
							</StatusButton>
						)}
					</DialogFooter>
				</Form>
			</DialogContent>
		</Dialog>
	)
}
