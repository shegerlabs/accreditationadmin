import { format } from 'date-fns'
import { Download, RotateCw, TriangleAlert, X } from 'lucide-react'
import * as React from 'react'
import { Button } from '~/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '~/components/ui/dialog'
import { cn } from '~/utils/misc'

export type CheckDocument = {
	type: 'PHOTO' | 'PASSPORT' | 'LETTER'
	label: string
	url: string
	contentType: string
}

export type CheckDetails = {
	title?: string | null
	firstName: string
	familyName: string
	gender: string
	dateOfBirth: string | Date
	nationality: string
	identityDocumentType?: string | null
	passportNumber?: string | null
	passportExpiry?: string | Date | null
	countryOfIssue?: string | null
	participantType: string
	organization: string
	jobTitle: string
	city?: string | null
	country: string
	email?: string | null
}

type Row = { label: string; value: string; mono?: boolean; expired?: boolean }

// Day first with the month spelled out, the way passports print dates.
const day = (value: string | Date | null | undefined) =>
	value ? format(new Date(value), 'd MMM yyyy') : 'N/A'

/**
 * Shows a participant's document with the details to check it against beside
 * it, so nothing has to be compared from memory. One dialog serves all of the
 * participant's documents; tabs switch between them.
 */
export function DocumentCheckDialog({
	documents,
	details,
	openType,
	onOpenTypeChange,
}: {
	documents: CheckDocument[]
	details: CheckDetails
	openType: CheckDocument['type'] | null
	onOpenTypeChange: (type: CheckDocument['type'] | null) => void
}) {
	const [reloadKey, setReloadKey] = React.useState(0)
	const opener = React.useRef<HTMLElement | null>(null)
	const current = documents.find(item => item.type === openType)
	// Keep showing the last document while the dialog animates out.
	const lastShown = React.useRef(current)
	if (current) lastShown.current = current
	const shown = current ?? lastShown.current

	if (!shown) return null

	const name = `${details.firstName} ${details.familyName}`
	const photo = documents.find(
		item => item.type === 'PHOTO' && item.contentType.startsWith('image/'),
	)
	const isNationalId = details.identityDocumentType === 'NATIONAL_ID'
	const expired = details.passportExpiry
		? new Date(details.passportExpiry) < new Date()
		: false

	const identity: Row[] = [
		{
			label: 'Name',
			value: [details.title, name].filter(Boolean).join(' '),
		},
		{ label: 'Gender', value: details.gender },
		{ label: 'Date of birth', value: day(details.dateOfBirth) },
		{ label: 'Nationality', value: details.nationality },
		{
			label: isNationalId ? 'National ID no.' : 'Passport no.',
			value: details.passportNumber ?? 'N/A',
			mono: true,
		},
		...(isNationalId
			? []
			: [
					{
						label: 'Passport expiry',
						value: day(details.passportExpiry),
						expired,
					},
				]),
		...(details.countryOfIssue
			? [{ label: 'Country of issue', value: details.countryOfIssue }]
			: []),
	]
	const work: Row[] = [
		{ label: 'Organization', value: details.organization },
		{ label: 'Job title', value: details.jobTitle },
		{
			label: 'Country',
			value: [...new Set([details.city, details.country])]
				.filter(Boolean)
				.join(', '),
		},
		{ label: 'Participant type', value: details.participantType },
		{ label: 'Email', value: details.email ?? 'N/A' },
	]
	// What the open document is evidence for comes first.
	const groups =
		shown.type === 'LETTER'
			? [
					{ title: 'Check against the letter', rows: work },
					{ title: 'Identity', rows: identity },
				]
			: [
					{
						title:
							shown.type === 'PASSPORT'
								? 'Check against the document'
								: 'Check against the photo',
						rows: identity,
					},
					{ title: 'Professional', rows: work },
				]

	const previewUrl = (url: string) =>
		`${url}${url.includes('?') ? '&' : '?'}mode=preview`

	const download = () => {
		const link = document.createElement('a')
		link.href = shown.url
		link.download = `${shown.label.toLowerCase()}.${shown.contentType.split('/')[1] || 'file'}`
		link.click()
	}

	const iconButton = 'h-8 w-8 shrink-0 rounded-full hover:bg-gray-100'

	return (
		<Dialog
			open={current !== undefined}
			onOpenChange={open => !open && onOpenTypeChange(null)}
		>
			<DialogContent
				hideCloseButton
				aria-describedby={undefined}
				// Opened from a tile on the page, not a dialog trigger, so hand focus
				// back to that tile on close.
				onOpenAutoFocus={() => {
					opener.current = document.activeElement as HTMLElement | null
				}}
				onCloseAutoFocus={() => opener.current?.focus()}
				className="flex h-[90vh] max-h-[90vh] w-[calc(100vw-2rem)] max-w-7xl flex-col gap-0 overflow-hidden rounded-lg p-0"
			>
				<div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b py-2 pl-5 pr-3">
					<DialogTitle className="min-w-0 flex-1 truncate text-base">
						{name} - {shown.label}
					</DialogTitle>
					{documents.length > 1 && (
						<div className="flex items-center gap-1">
							{documents.map(item => (
								<button
									key={item.type}
									type="button"
									aria-pressed={item.type === shown.type}
									onClick={() => onOpenTypeChange(item.type)}
									className={cn(
										'h-8 whitespace-nowrap rounded-md px-2.5 text-sm font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900',
										item.type === shown.type && 'bg-slate-100 text-slate-900',
									)}
								>
									{item.label}
								</button>
							))}
						</div>
					)}
					<div className="flex items-center gap-1">
						<Button
							variant="ghost"
							size="icon"
							className={iconButton}
							aria-label="Reload document"
							onClick={() => setReloadKey(key => key + 1)}
						>
							<RotateCw className="h-4 w-4" />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							className={iconButton}
							aria-label="Download document"
							onClick={download}
						>
							<Download className="h-4 w-4" />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							className={iconButton}
							aria-label="Close"
							onClick={() => onOpenTypeChange(null)}
						>
							<X className="h-4 w-4" />
						</Button>
					</div>
				</div>

				<div className="flex min-h-0 flex-1 flex-col md:flex-row">
					<div className="min-h-0 flex-1 bg-slate-100">
						{shown.contentType.startsWith('image/') ? (
							<div className="flex h-full items-center justify-center overflow-auto p-3">
								<img
									key={`${shown.type}-${reloadKey}`}
									src={previewUrl(shown.url)}
									alt={`${name} - ${shown.label}`}
									className="max-h-full max-w-full rounded-md object-contain"
								/>
							</div>
						) : shown.contentType === 'application/pdf' ? (
							<iframe
								key={`${shown.type}-${reloadKey}`}
								src={previewUrl(shown.url)}
								title={`${name} - ${shown.label}`}
								className="h-full w-full border-0"
							/>
						) : (
							<div className="flex h-full items-center justify-center p-4 text-sm text-slate-500">
								This file type can’t be previewed. Download it to check it.
							</div>
						)}
					</div>

					<aside
						aria-label="Participant details"
						className="max-h-[40%] shrink-0 overflow-y-auto border-t md:max-h-none md:w-80 md:border-l md:border-t-0"
					>
						<div className="flex flex-col gap-6 p-5">
							{shown.type === 'PASSPORT' && photo && (
								<div className="flex items-center gap-3">
									<img
										src={previewUrl(photo.url)}
										alt={`${name}, as submitted`}
										width={72}
										height={72}
										className="h-[72px] w-[72px] shrink-0 rounded-md border object-cover"
									/>
									<p className="text-sm text-slate-500">
										Submitted photo, to compare with the face on the document.
									</p>
								</div>
							)}
							{groups.map((group, index) => (
								<section key={group.title} className="flex flex-col gap-3">
									<h3
										className={cn(
											'text-xs font-medium uppercase tracking-wider',
											index === 0 ? 'text-slate-900' : 'text-slate-500',
										)}
									>
										{group.title}
									</h3>
									<dl className="flex flex-col gap-3">
										{group.rows.map(row => (
											<div key={row.label} className="flex flex-col gap-0.5">
												<dt className="text-xs text-slate-500">{row.label}</dt>
												<dd
													className={cn(
														'break-words text-slate-900',
														index === 0 ? 'text-base font-medium' : 'text-sm',
														row.mono && 'font-mono tracking-wide',
														row.expired && 'text-red-700',
													)}
												>
													{row.value || 'N/A'}
													{row.expired && (
														<span className="ml-2 inline-flex items-center gap-1 align-middle text-xs font-medium">
															<TriangleAlert
																className="h-3.5 w-3.5"
																aria-hidden="true"
															/>
															Expired
														</span>
													)}
												</dd>
											</div>
										))}
									</dl>
								</section>
							))}
						</div>
					</aside>
				</div>
			</DialogContent>
		</Dialog>
	)
}
