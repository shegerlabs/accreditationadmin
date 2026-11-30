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

export type ParticipantInfo = z.infer<typeof ParticipantInfoSchema>
