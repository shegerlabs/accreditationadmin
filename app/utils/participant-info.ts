import { z } from 'zod'
import { xssTransform } from './validations'

// The personal and professional details staff may correct on a participant.
// Mirrors the registration app's own edit form, minus the "passport must not be
// expired" rule: staff record what the document says, even when it has lapsed.
export const ParticipantInfoSchema = z
	.object({
		gender: z.enum(['MALE', 'FEMALE'], {
			required_error: 'Gender is required',
		}),
		titleId: z.string({ required_error: 'Title is required' }),
		firstName: z
			.string({ required_error: 'First Name is required' })
			.max(100, { message: 'First Name is too long' })
			.transform(xssTransform),
		familyName: z
			.string({ required_error: 'Family Name is required' })
			.max(100, { message: 'Family Name is too long' })
			.transform(xssTransform),
		// .refine, not .max(new Date()): the bound must be read per request, not
		// once when the server starts.
		dateOfBirth: z
			.date({ required_error: 'Date of Birth is required' })
			.refine(date => date <= new Date(), {
				message: 'Date of Birth cannot be in the future',
			}),
		nationalityId: z.string({ required_error: 'Nationality is required' }),
		identityDocumentType: z.enum(['PASSPORT', 'NATIONAL_ID'], {
			required_error: 'ID type is required',
		}),
		passportNumber: z
			.string({ required_error: 'ID/Passport Number is required' })
			.regex(/^[a-zA-Z0-9- ]+$/, { message: 'Invalid ID/passport number' })
			.transform(value => value.replace(/[- ]/g, '').toUpperCase()),
		passportExpiry: z.date().optional(),
		// Optional: registrations made before the portal asked for it have none.
		countryOfIssueId: z.string().optional(),
		organization: z
			.string({ required_error: 'Organization is required' })
			.max(200, { message: 'Organization is too long' })
			.transform(xssTransform),
		jobTitle: z
			.string({ required_error: 'Job Title is required' })
			.max(200, { message: 'Job Title is too long' })
			.transform(xssTransform),
		countryId: z.string({ required_error: 'Country is required' }),
		city: z
			.string({ required_error: 'City is required' })
			.max(100, { message: 'City is too long' })
			.transform(xssTransform),
		email: z
			.string()
			.email({ message: 'Email is invalid' })
			.max(100, { message: 'Email is too long' })
			.transform(value => value.toLowerCase())
			.optional(),
		telephone: z
			.string()
			.max(30, { message: 'Phone Number is too long' })
			.regex(/^\+?[0-9\s().-]+$/, { message: 'Phone Number is invalid' })
			.optional(),
	})
	.superRefine((data, ctx) => {
		if (!data.passportNumber) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: 'ID/Passport Number is required',
				path: ['passportNumber'],
			})
		}
		if (data.identityDocumentType === 'PASSPORT' && !data.passportExpiry) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: 'Passport Expiry is required',
				path: ['passportExpiry'],
			})
		}
	})

// Support staff register with their participant type as their job title;
// staff then record which kind of support staff they are.
const SUPPORT_STAFF_TYPE = 'Support Staff'
const SUPPORT_STAFF_JOB_TITLES = [
	'Driver',
	'Service Officer',
	'IT Support',
	'Multimedia Support',
	'Admin Assistants',
	'Legal Assistants',
	'General Assistants',
	'Legislative Clerks',
	'Hansard Support',
	'Documentation Assistants',
]

export function isSupportStaffJobTitle(jobTitle: string) {
	return SUPPORT_STAFF_JOB_TITLES.includes(jobTitle)
}

/**
 * The job titles a participant of this type is limited to, or null when the
 * job title is free text. The current one stays on offer, so saving an
 * untouched form never changes it.
 */
export function jobTitleChoices(
	participantTypeName: string | undefined,
	currentJobTitle: string,
) {
	if (
		participantTypeName?.trim().toLowerCase() !==
		SUPPORT_STAFF_TYPE.toLowerCase()
	) {
		return null
	}
	return [
		...new Set([
			currentJobTitle,
			SUPPORT_STAFF_TYPE,
			...SUPPORT_STAFF_JOB_TITLES,
		]),
	]
}

export type ParticipantInfo = z.infer<typeof ParticipantInfoSchema>
