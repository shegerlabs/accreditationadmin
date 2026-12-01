import { useFetcher, useRevalidator } from '@remix-run/react'
import { Printer } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AuthenticityTokenInput } from 'remix-utils/csrf/react'
import { HoneypotInputs } from 'remix-utils/honeypot/react'
import { toast } from 'sonner'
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

export type PrinterExportKind = 'screening' | 'vip' | 'photos'

type Pending = {
	kind: PrinterExportKind
	query: string
	exportedAt: string
	awaiting: number
}

function downloadName(response: Response) {
	const disposition = response.headers.get('content-disposition') ?? ''
	return /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'export'
}

function saveBlob(blob: Blob, name: string) {
	const url = URL.createObjectURL(blob)
	const link = document.createElement('a')
	link.href = url
	link.download = name
	document.body.appendChild(link)
	link.click()
	link.remove()
	setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * A printer's export: fetch the file, hand it to the browser to save, then ask
 * whether to mark the participants awaiting print in it as Printed. The page
 * can't tell a saved file from a cancelled save dialog, so the printer says.
 * Nobody is marked until they do.
 *
 * `start(url, kind)` begins an export; render `dialog` somewhere on the page.
 */
export function usePrinterExport() {
	const revalidator = useRevalidator()
	const [busy, setBusy] = useState(false)
	const [pending, setPending] = useState<Pending | null>(null)

	async function start(url: string, kind: PrinterExportKind) {
		if (busy) return
		setBusy(true)
		try {
			// A refused export answers with a redirect back to the list carrying
			// the reason as a toast. Don't follow it; reload the page's data so the
			// toast shows here.
			const response = await fetch(url, { redirect: 'manual' })
			if (response.type === 'opaqueredirect') {
				revalidator.revalidate()
				return
			}
			if (!response.ok) throw new Error(`Export failed: ${response.status}`)

			saveBlob(await response.blob(), downloadName(response))

			const awaiting = Number(response.headers.get('x-awaiting-print'))
			const exportedAt = response.headers.get('x-exported-at')
			if (awaiting > 0 && exportedAt) {
				setPending({
					kind,
					query: new URL(url, window.location.href).search.slice(1),
					exportedAt,
					awaiting,
				})
			}
		} catch (error) {
			console.error(error)
			toast.error('Export failed', {
				description: 'The file could not be prepared. Please try again.',
			})
		} finally {
			setBusy(false)
		}
	}

	const dialog = pending ? (
		<MarkPrintedDialog pending={pending} onClose={() => setPending(null)} />
	) : null

	return { start, busy, dialog }
}

function MarkPrintedDialog({
	pending: { kind, query, exportedAt, awaiting },
	onClose,
}: {
	pending: Pending
	onClose: () => void
}) {
	const fetcher = useFetcher()
	const isSubmitting = fetcher.state !== 'idle'
	const done = fetcher.state === 'idle' && fetcher.data != null
	useEffect(() => {
		if (done) onClose()
	}, [done, onClose])

	const people = awaiting === 1 ? '1 participant' : `${awaiting} participants`

	return (
		<Dialog
			open={true}
			onOpenChange={open => !open && !isSubmitting && onClose()}
		>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-100">
						<Printer className="h-6 w-6 text-green-700" />
					</div>
					<DialogTitle className="text-center">Mark as printed?</DialogTitle>
					<DialogDescription className="text-center">
						The file includes {people} awaiting print. If you saved it, mark{' '}
						{awaiting === 1 ? 'them' : 'them all'} as Printed; they are emailed
						that their badge is ready.
					</DialogDescription>
				</DialogHeader>
				<p className="text-center text-sm text-muted-foreground">
					If you cancelled the save or don&apos;t need the file, choose Not now.
					Nothing changes and they stay awaiting print.
				</p>
				<fetcher.Form method="POST" action="/printer/resources/mark-exported">
					<AuthenticityTokenInput />
					<HoneypotInputs />
					<input type="hidden" name="kind" value={kind} />
					<input type="hidden" name="query" value={query} />
					<input type="hidden" name="exportedAt" value={exportedAt} />
					<DialogFooter className="gap-2 sm:gap-0">
						<Button
							type="button"
							variant="outline"
							onClick={onClose}
							disabled={isSubmitting}
						>
							Not now
						</Button>
						<StatusButton
							type="submit"
							status={isSubmitting ? 'pending' : 'idle'}
							disabled={isSubmitting}
						>
							Mark as printed
						</StatusButton>
					</DialogFooter>
				</fetcher.Form>
			</DialogContent>
		</Dialog>
	)
}
