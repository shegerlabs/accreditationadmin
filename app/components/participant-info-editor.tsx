import { getFormProps, useForm, type SubmissionResult } from '@conform-to/react'
import { getZodConstraint, parseWithZod } from '@conform-to/zod'
import { Form, useNavigate, useNavigation } from '@remix-run/react'
import { AuthenticityTokenInput } from 'remix-utils/csrf/react'
import { HoneypotInputs } from 'remix-utils/honeypot/react'
import { DatePickerField } from '~/components/conform/DatePickerField'
import { InputField } from '~/components/conform/InputField'
import { SelectField } from '~/components/conform/SelectField'
import { ErrorList, Field, FieldError } from '~/components/forms'
import { Button } from '~/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '~/components/ui/dialog'
import { Label } from '~/components/ui/label'
import { StatusButton } from '~/components/ui/status-button'
import { ParticipantInfoSchema } from '~/utils/participant-info'

type Option = { id: string; name: string }

export function ParticipantInfoEditor({
	participant,
	titles,
	countries,
	issuingCountries,
	jobTitles,
	lastResult,
	closeTo,
}: {
	participant: {
		gender: string
		titleId: string
		firstName: string
		familyName: string
		dateOfBirth: string
		nationalityId: string
		identityDocumentType: string
		passportNumber: string
		passportExpiry: string | null
		countryOfIssueId: string | null
		organization: string
		jobTitle: string
		countryId: string
		city: string
		email: string | null
		telephone: string | null
	}
	titles: Option[]
	countries: Option[]
	/** The countries plus the organisations that issue travel documents. */
	issuingCountries: Option[]
	/** Set when the participant's type limits the job title to these. */
	jobTitles: string[] | null
	lastResult?: SubmissionResult<string[]> | null
	/** Where Cancel, Close and a successful save lead back to. */
	closeTo: string
}) {
	const navigate = useNavigate()
	const navigation = useNavigation()
	const isSubmitting = navigation.state === 'submitting'

	const [form, fields] = useForm({
		id: 'edit-participant-info-form',
		constraint: getZodConstraint(ParticipantInfoSchema),
		lastResult,
		defaultValue: {
			// Stored casing varies (registrations write MALE, sample data Male).
			gender: participant.gender.toUpperCase(),
			titleId: participant.titleId,
			firstName: participant.firstName,
			familyName: participant.familyName,
			dateOfBirth: participant.dateOfBirth,
			nationalityId: participant.nationalityId,
			identityDocumentType: participant.identityDocumentType,
			passportNumber: participant.passportNumber,
			passportExpiry: participant.passportExpiry ?? undefined,
			countryOfIssueId: participant.countryOfIssueId ?? undefined,
			organization: participant.organization,
			jobTitle: participant.jobTitle,
			countryId: participant.countryId,
			city: participant.city,
			email: participant.email ?? undefined,
			telephone: participant.telephone ?? undefined,
		},
		onValidate({ formData }) {
			return parseWithZod(formData, { schema: ParticipantInfoSchema })
		},
		shouldRevalidate: 'onBlur',
	})

	const isNationalId = fields.identityDocumentType.value === 'NATIONAL_ID'
	const countryItems = countries.map(country => ({
		name: country.name,
		value: country.id,
	}))
	const handleClose = () => navigate(closeTo)

	return (
		<Dialog open={true} onOpenChange={handleClose}>
			<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle>
						Edit Info - {participant.firstName} {participant.familyName}
					</DialogTitle>
					<DialogDescription>
						Correct the participant&apos;s personal and professional details.
						Every change is recorded in the audit log.
					</DialogDescription>
				</DialogHeader>

				<Form method="POST" {...getFormProps(form)}>
					<AuthenticityTokenInput />
					<HoneypotInputs />

					<div className="space-y-6 py-4">
						<fieldset className="space-y-4">
							<legend className="mb-3 text-sm font-semibold text-slate-700">
								Personal
							</legend>

							<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
								<Field>
									<Label htmlFor={fields.titleId.id}>Title</Label>
									<SelectField
										meta={fields.titleId}
										items={titles.map(title => ({
											name: title.name,
											value: title.id,
										}))}
										placeholder="Select"
									/>
									{fields.titleId.errors && (
										<FieldError>{fields.titleId.errors}</FieldError>
									)}
								</Field>
								<Field>
									<Label htmlFor={fields.firstName.id}>First Name</Label>
									<InputField
										meta={fields.firstName}
										type="text"
										autoCapitalize="words"
										autoCorrect="off"
										spellCheck={false}
									/>
									{fields.firstName.errors && (
										<FieldError>{fields.firstName.errors}</FieldError>
									)}
								</Field>
								<Field>
									<Label htmlFor={fields.familyName.id}>Family Name</Label>
									<InputField
										meta={fields.familyName}
										type="text"
										autoCapitalize="words"
										autoCorrect="off"
										spellCheck={false}
									/>
									{fields.familyName.errors && (
										<FieldError>{fields.familyName.errors}</FieldError>
									)}
								</Field>
							</div>

							<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
								<Field>
									<Label htmlFor={fields.gender.id}>Gender</Label>
									<SelectField
										meta={fields.gender}
										items={[
											{ name: 'Male', value: 'MALE' },
											{ name: 'Female', value: 'FEMALE' },
										]}
										placeholder="Select"
									/>
									{fields.gender.errors && (
										<FieldError>{fields.gender.errors}</FieldError>
									)}
								</Field>
								<Field>
									<Label htmlFor={fields.dateOfBirth.id}>Date of Birth</Label>
									<DatePickerField meta={fields.dateOfBirth} />
									{fields.dateOfBirth.errors && (
										<FieldError>{fields.dateOfBirth.errors}</FieldError>
									)}
								</Field>
								<Field>
									<Label htmlFor={fields.nationalityId.id}>Nationality</Label>
									<SelectField
										meta={fields.nationalityId}
										items={countryItems}
										placeholder="Select"
									/>
									{fields.nationalityId.errors && (
										<FieldError>{fields.nationalityId.errors}</FieldError>
									)}
								</Field>
							</div>

							<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
								<Field>
									<Label htmlFor={fields.identityDocumentType.id}>
										ID Type
									</Label>
									<SelectField
										meta={fields.identityDocumentType}
										items={[
											{ name: 'Passport', value: 'PASSPORT' },
											{ name: 'National ID', value: 'NATIONAL_ID' },
										]}
										placeholder="Select"
									/>
									{fields.identityDocumentType.errors && (
										<FieldError>
											{fields.identityDocumentType.errors}
										</FieldError>
									)}
								</Field>
								<Field>
									<Label htmlFor={fields.passportNumber.id}>
										{isNationalId ? 'National ID No.' : 'Passport No.'}
									</Label>
									<InputField
										meta={fields.passportNumber}
										type="text"
										autoCapitalize="characters"
										autoCorrect="off"
										spellCheck={false}
									/>
									{fields.passportNumber.errors && (
										<FieldError>{fields.passportNumber.errors}</FieldError>
									)}
								</Field>
								{!isNationalId && (
									<Field>
										<Label htmlFor={fields.passportExpiry.id}>
											Passport Expiry
										</Label>
										<DatePickerField meta={fields.passportExpiry} />
										{fields.passportExpiry.errors && (
											<FieldError>{fields.passportExpiry.errors}</FieldError>
										)}
									</Field>
								)}
								{!isNationalId && (
									<Field>
										<Label htmlFor={fields.countryOfIssueId.id}>
											Country of Issue
										</Label>
										<SelectField
											meta={fields.countryOfIssueId}
											items={issuingCountries.map(country => ({
												name: country.name,
												value: country.id,
											}))}
											placeholder="Select"
										/>
										{fields.countryOfIssueId.errors && (
											<FieldError>{fields.countryOfIssueId.errors}</FieldError>
										)}
									</Field>
								)}
							</div>
						</fieldset>

						<fieldset className="space-y-4">
							<legend className="mb-3 text-sm font-semibold text-slate-700">
								Professional
							</legend>

							<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
								<Field>
									<Label htmlFor={fields.organization.id}>Organization</Label>
									<InputField meta={fields.organization} type="text" />
									{fields.organization.errors && (
										<FieldError>{fields.organization.errors}</FieldError>
									)}
								</Field>
								<Field>
									<Label htmlFor={fields.jobTitle.id}>Job Title</Label>
									{jobTitles ? (
										<SelectField
											meta={fields.jobTitle}
											items={jobTitles.map(jobTitle => ({
												name: jobTitle,
												value: jobTitle,
											}))}
											placeholder="Select"
										/>
									) : (
										<InputField meta={fields.jobTitle} type="text" />
									)}
									{fields.jobTitle.errors && (
										<FieldError>{fields.jobTitle.errors}</FieldError>
									)}
								</Field>
							</div>

							<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
								<Field>
									<Label htmlFor={fields.countryId.id}>Country</Label>
									<SelectField
										meta={fields.countryId}
										items={countryItems}
										placeholder="Select"
									/>
									{fields.countryId.errors && (
										<FieldError>{fields.countryId.errors}</FieldError>
									)}
								</Field>
								<Field>
									<Label htmlFor={fields.city.id}>City</Label>
									<InputField meta={fields.city} type="text" />
									{fields.city.errors && (
										<FieldError>{fields.city.errors}</FieldError>
									)}
								</Field>
								<Field>
									<Label htmlFor={fields.email.id}>Email</Label>
									<InputField
										meta={fields.email}
										type="email"
										autoCapitalize="none"
										autoCorrect="off"
										spellCheck={false}
									/>
									{fields.email.errors && (
										<FieldError>{fields.email.errors}</FieldError>
									)}
								</Field>
								<Field>
									<Label htmlFor={fields.telephone.id}>Phone Number</Label>
									<InputField meta={fields.telephone} type="tel" />
									{fields.telephone.errors && (
										<FieldError>{fields.telephone.errors}</FieldError>
									)}
								</Field>
							</div>
						</fieldset>

						<ErrorList id={form.errorId} errors={form.errors} />
					</div>

					<DialogFooter className="gap-2 sm:gap-0">
						<Button
							type="button"
							variant="outline"
							onClick={handleClose}
							disabled={isSubmitting}
						>
							Cancel
						</Button>
						<StatusButton
							type="submit"
							status={isSubmitting ? 'pending' : 'idle'}
							disabled={isSubmitting}
						>
							Save Changes
						</StatusButton>
					</DialogFooter>
				</Form>
			</DialogContent>
		</Dialog>
	)
}
