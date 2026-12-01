import { Link, useSearchParams } from '@remix-run/react'
import { ArrowLeft, Download } from 'lucide-react'
import { Button } from '~/components/ui/button'
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from '~/components/ui/card'
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from '~/components/ui/table'

/**
 * The Excel screening list as it will be exported, with the download buttons.
 * `preview` comes from previewScreeningList; the page's own search params are
 * the list's search and filters, and are passed on to the download.
 */
export function ExportPreview({
	preview: { headers, rows, total, organisations },
	downloadPath,
	listPath,
	warning,
}: {
	preview: {
		headers: string[]
		rows: { id: string; cells: string[] }[]
		total: number
		organisations: number
	}
	downloadPath: string
	listPath: string
	/** Shown above the table when downloading does more than download. */
	warning?: string
}) {
	const [searchParams] = useSearchParams()

	const withParams = (path: string, params: URLSearchParams) =>
		`${path}${params.size ? '?' + params.toString() : ''}`
	const downloadUrl = (extra: Record<string, string> = {}) => {
		const params = new URLSearchParams(searchParams)
		for (const [key, value] of Object.entries(extra)) params.set(key, value)
		return withParams(downloadPath, params)
	}
	// Back to the list as it was filtered; a selection is not kept.
	const listParams = new URLSearchParams(searchParams)
	listParams.delete('selectedIds')

	return (
		<Card>
			<CardHeader>
				<div className="flex flex-wrap items-start justify-between gap-4">
					<div className="space-y-1.5">
						<CardTitle>Export Preview</CardTitle>
						<CardDescription>
							{total === 0
								? 'No participants match the current search and filters.'
								: `${total} ${total === 1 ? 'participant' : 'participants'} in ${organisations} ${organisations === 1 ? 'organisation' : 'organisations'}, as the Excel screening list will show them.`}
							{total > rows.length &&
								` Showing the first ${rows.length}; the file contains all of them.`}
						</CardDescription>
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<Button size="sm" variant="outline" className="gap-1" asChild>
							<Link to={withParams(listPath, listParams)}>
								<ArrowLeft className="h-4 w-4" />
								Back
							</Link>
						</Button>
						{total > 0 && (
							<>
								<Button size="sm" variant="outline" className="gap-1" asChild>
									<a href={downloadUrl({ files: 'separate' })}>
										<Download className="h-4 w-4" />A file per organisation
										(ZIP)
									</a>
								</Button>
								<Button size="sm" className="gap-1" asChild>
									<a href={downloadUrl()}>
										<Download className="h-4 w-4" />
										One file
									</a>
								</Button>
							</>
						)}
					</div>
				</div>
			</CardHeader>
			{total > 0 && (
				<CardContent className="space-y-4">
					{warning && (
						<p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
							{warning}
						</p>
					)}
					{/* w-0 min-w-full: the wide table scrolls inside the card instead of
					    stretching the page, whatever layout the card sits in. */}
					<div className="w-0 min-w-full overflow-x-auto rounded-md border">
						<Table className="text-xs">
							<TableHeader>
								<TableRow>
									<TableHead className="whitespace-nowrap">#</TableHead>
									{headers.map(header => (
										<TableHead key={header} className="whitespace-nowrap">
											{header}
										</TableHead>
									))}
								</TableRow>
							</TableHeader>
							<TableBody>
								{rows.map((row, index) => (
									<TableRow key={row.id}>
										<TableCell className="text-muted-foreground">
											{index + 1}
										</TableCell>
										{row.cells.map((cell, column) => (
											<TableCell
												key={headers[column]}
												className="whitespace-nowrap"
											>
												{cell}
											</TableCell>
										))}
									</TableRow>
								))}
							</TableBody>
						</Table>
					</div>
				</CardContent>
			)}
		</Card>
	)
}
