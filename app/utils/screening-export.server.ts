import ExcelJS from 'exceljs'
import { isIssued } from '~/utils/badge-status'
import {
	formatExportDate,
	type ExportParticipant,
} from '~/utils/participant-export.server'
import { isSupportStaffJobTitle } from '~/utils/participant-info'

// Modelled on the security screening template: red bold headers above the
// rows. Either a workbook per organisation, each with the template's "Company
// Name" block across rows 1-2, or everyone on one sheet without that block.
//
// Rows of people whose badge was not yet printed when the file was made are
// filled yellow and listed first; those already printed follow, unfilled. So
// a repeat export shows who is new since the last one. Printers mark people
// as printed only after the file is made, so the people it prints are still
// new in that file.

type Column = {
	header: string
	width: number
	value: (p: ExportParticipant) => string | Date | null
	date?: boolean
}

const hasNationalId = (p: ExportParticipant) =>
	p.identityDocumentType === 'NATIONAL_ID'
const nationality = (p: ExportParticipant) => p.nationality?.name ?? ''

const columns: Column[] = [
	{ header: 'Family Name/ Surname', width: 24, value: p => p.familyName },
	{ header: 'Full First Name', width: 22, value: p => p.firstName },
	{ header: 'Initials', width: 9, value: p => initials(p.firstName) },
	{ header: 'Title', width: 9, value: p => p.title?.name ?? '' },
	{ header: 'Organisation', width: 28, value: p => p.organization },
	{ header: 'Function', width: 24, value: p => p.jobTitle },
	{ header: 'Gender', width: 10, value: p => p.gender },
	{ header: 'Nationality', width: 18, value: nationality },
	{
		header: 'ID Number',
		width: 20,
		value: p => (hasNationalId(p) ? p.passportNumber : ''),
	},
	{
		header: 'Passport Number',
		width: 20,
		value: p => (hasNationalId(p) ? '' : p.passportNumber),
	},
	{ header: 'Date of Birth', width: 14, value: p => p.dateOfBirth, date: true },
	// Registrations made before the portal asked for the issuing country have
	// none recorded. The portal only accepts a national ID from South Africa,
	// and a passport is normally issued by the holder's country of nationality.
	{
		header: 'Country of Issue',
		width: 18,
		value: p =>
			p.countryOfIssue?.name ??
			(hasNationalId(p) ? 'South Africa' : nationality(p)),
	},
	{
		header: 'Passport Expiry Date',
		width: 16,
		value: p => (hasNationalId(p) ? null : p.passportExpiry),
		date: true,
	},
	{ header: 'Email', width: 30, value: p => p.email ?? '' },
	{ header: 'Mobile', width: 18, value: p => p.telephone ?? '' },
	{
		header: 'Address',
		width: 40,
		value: p => [p.address, p.city, p.country?.name].filter(Boolean).join(', '),
	},
	{ header: 'Category', width: 22, value: p => p.participantType?.name ?? '' },
]

// Support staff, interpreters and translators work for the parliament itself, so they are
// screened under it. Their function is the job title staff picked for them,
// or else their participant type, whatever they typed when registering.
const PARLIAMENT_STAFF_TYPES = ['support staff', 'interpreter', 'translator']
function forScreening(participants: ExportParticipant[]) {
	return participants.map(p => {
		const type = p.participantType?.name.trim()
		return type && PARLIAMENT_STAFF_TYPES.includes(type.toLowerCase())
			? {
					...p,
					organization: 'Pan-African Parliament',
					jobTitle: isSupportStaffJobTitle(p.jobTitle) ? p.jobTitle : type,
				}
			: p
	})
}

const red = { argb: 'FFFF0000' }
const thin = { style: 'thin' as const, color: { argb: 'FFBFBFBF' } }
const thick = { style: 'thick' as const }
const newFill: ExcelJS.Fill = {
	type: 'pattern',
	pattern: 'solid',
	fgColor: { argb: 'FFFFF2CC' },
}

const alreadyPrinted = (p: ExportParticipant) => isIssued(p.status)

/** The new people first, then those already printed; each keeps its order. */
function newFirst(participants: ExportParticipant[]) {
	return [
		...participants.filter(p => !alreadyPrinted(p)),
		...participants.filter(alreadyPrinted),
	]
}

function initials(firstName: string) {
	return firstName
		.split(/[\s-]+/)
		.filter(Boolean)
		.map(name => name[0].toUpperCase())
		.join('')
}

/** Excel sheet names: at most 31 characters, none of []:*?/\, unique. */
function sheetName(organization: string, used: Set<string>) {
	const base =
		organization
			.replace(/[[\]:*?/\\]/g, ' ')
			.replace(/\s+/g, ' ')
			.trim()
			.slice(0, 31)
			.trim() || 'No organisation'
	let name = base
	for (let n = 2; used.has(name.toLowerCase()); n++) {
		const suffix = ` (${n})`
		name = base.slice(0, 31 - suffix.length) + suffix
	}
	used.add(name.toLowerCase())
	return name
}

function addScreeningSheet(
	workbook: ExcelJS.Workbook,
	name: string,
	organization: string | null,
	participants: ExportParticipant[],
) {
	const headerRowNumber = organization === null ? 1 : 3
	const sheet = workbook.addWorksheet(name, {
		views: [{ state: 'frozen', ySplit: headerRowNumber }],
		pageSetup: {
			paperSize: 9,
			orientation: 'landscape',
			fitToPage: true,
			fitToWidth: 1,
			fitToHeight: 0,
		},
	})
	sheet.columns = columns.map(c => ({ width: c.width }))

	if (organization !== null) {
		sheet.mergeCells('A1:A2')
		sheet.mergeCells('B1:E2')
		const label = sheet.getCell('A1')
		label.value = 'Company Name'
		label.font = { name: 'Times New Roman', size: 16, bold: true, color: red }
		const company = sheet.getCell('B1')
		company.value = organization
		company.font = { name: 'Arial', size: 14, bold: true }
		for (const cell of [label, company]) {
			cell.alignment = {
				vertical: 'middle',
				horizontal: 'center',
				wrapText: true,
			}
			cell.border = { top: thick, left: thick, bottom: thick, right: thick }
		}
		sheet.getRow(1).height = 24
		sheet.getRow(2).height = 24
	}

	const headerRow = sheet.getRow(headerRowNumber)
	headerRow.height = 43.5
	columns.forEach((column, index) => {
		const cell = headerRow.getCell(index + 1)
		cell.value = column.header
		cell.font = { name: 'Arial', size: 11, bold: true, color: red }
		cell.alignment = {
			vertical: 'middle',
			horizontal: 'center',
			wrapText: true,
		}
		cell.border = { top: thin, left: thin, bottom: thin, right: thin }
	})

	for (const participant of participants) {
		const row = sheet.addRow(columns.map(column => column.value(participant)))
		row.font = { name: 'Arial', size: 10 }
		columns.forEach((column, index) => {
			const cell = row.getCell(index + 1)
			cell.border = { top: thin, left: thin, bottom: thin, right: thin }
			cell.alignment = { vertical: 'middle', wrapText: true }
			if (column.date) cell.numFmt = 'dd/mm/yyyy'
			if (!alreadyPrinted(participant)) cell.fill = newFill
		})
	}

	sheet.autoFilter = {
		from: { row: headerRowNumber, column: 1 },
		to: { row: headerRowNumber, column: columns.length },
	}
}

function groupByOrganisation(participants: ExportParticipant[]) {
	const byOrganisation = new Map<string, ExportParticipant[]>()
	for (const participant of participants) {
		const key = participant.organization.trim()
		byOrganisation.set(key, [...(byOrganisation.get(key) ?? []), participant])
	}
	return [...byOrganisation.entries()].sort(([a], [b]) => a.localeCompare(b))
}

function newWorkbook() {
	const workbook = new ExcelJS.Workbook()
	workbook.created = new Date()
	return workbook
}

/**
 * One workbook with everyone on a single sheet: the new people ordered by
 * organisation, then those already printed, ordered by organisation.
 */
export async function createScreeningWorkbook(
	participants: ExportParticipant[],
) {
	const workbook = newWorkbook()
	addScreeningSheet(
		workbook,
		'Screening list',
		null,
		newFirst(
			groupByOrganisation(forScreening(participants)).flatMap(
				([, members]) => members,
			),
		),
	)
	return Buffer.from(await workbook.xlsx.writeBuffer())
}

/**
 * The download's name without date or extension: the participant types
 * (categories) in the file, e.g. "Support Staff" or "Interpreter, Translator".
 * A file mixing more than three is just the screening list.
 */
export function screeningFileBase(participants: ExportParticipant[]) {
	const categories = [
		...new Set(
			participants
				.map(p => p.participantType?.name.trim())
				.filter((name): name is string => Boolean(name)),
		),
	].sort((a, b) => a.localeCompare(b))
	if (categories.length === 0 || categories.length > 3) return 'screening-list'
	return (
		categories
			.join(', ')
			// Not allowed in file names, or outside what a download header can carry.
			.replace(/[<>:"/\\|?*]|[^\x20-\x7e]/g, ' ')
			.replace(/\s+/g, ' ')
			.trim() || 'screening-list'
	)
}

// Enough rows to judge the list without sending a huge page to the browser.
export const PREVIEW_ROWS = 200

/**
 * What the single-sheet workbook will contain, as text: the same columns,
 * values and order, cut to the first `limit` rows. `alreadyPrinted` counts
 * the rows the file leaves unhighlighted, across the whole list.
 */
export function previewScreeningList(
	participants: ExportParticipant[],
	limit: number,
) {
	const organisations = groupByOrganisation(forScreening(participants))
	const ordered = newFirst(organisations.flatMap(([, members]) => members))
	return {
		headers: columns.map(column => column.header),
		total: ordered.length,
		organisations: organisations.length,
		alreadyPrinted: ordered.filter(alreadyPrinted).length,
		rows: ordered.slice(0, limit).map(participant => ({
			id: participant.id,
			isNew: !alreadyPrinted(participant),
			cells: columns.map(column => {
				const value = column.value(participant)
				return value instanceof Date ? formatExportDate(value) : (value ?? '')
			}),
		})),
	}
}

/** File names: no characters Windows or macOS reject, unique ignoring case. */
function fileName(organization: string, used: Set<string>) {
	const base =
		organization
			.replace(/[<>:"/\\|?*]/g, ' ')
			.replace(/\s+/g, ' ')
			.trim()
			.replace(/^\.+|\.+$/g, '')
			.slice(0, 100)
			.trim() || 'No organisation'
	let name = base
	for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})`
	used.add(name.toLowerCase())
	return `${name}.xlsx`
}

/** A separate workbook per organisation, each with a single sheet. */
export async function createScreeningWorkbooks(
	participants: ExportParticipant[],
) {
	const used = new Set<string>()
	const files: { name: string; content: Buffer }[] = []
	for (const [organization, members] of groupByOrganisation(
		forScreening(participants),
	)) {
		const workbook = newWorkbook()
		addScreeningSheet(
			workbook,
			sheetName(organization, new Set()),
			organization,
			newFirst(members),
		)
		files.push({
			name: fileName(organization, used),
			content: Buffer.from(await workbook.xlsx.writeBuffer()),
		})
	}
	return files
}
