import { ActionFunctionArgs, json, LoaderFunctionArgs } from '@remix-run/node'
import { useActionData, useLoaderData, useSearchParams } from '@remix-run/react'
import { ErrorDisplay, GeneralErrorBoundary } from '~/components/error-boundary'
import { ParticipantInfoEditor } from '~/components/participant-info-editor'
import {
	getUserAccessibleStepIds,
	requireUserWithRoles,
} from '~/utils/auth.server'
import { validateCSRF } from '~/utils/csrf.server'
import { checkHoneypot } from '~/utils/honeypot.server'
import { invariantResponse } from '~/utils/misc'
import {
	loadParticipantInfo,
	saveParticipantInfo,
} from '~/utils/participant-info.server'

// Validators may only edit participants waiting at a step they are assigned to,
// the same rule as the request page this dialog opens over.
async function requireEditableParticipant(request: Request, id?: string) {
	const user = await requireUserWithRoles(request, ['validator', 'reviewer'])
	invariantResponse(id, 'Participant ID required')
	const stepIds = await getUserAccessibleStepIds(user.id, [
		'validator',
		'reviewer',
	])
	return { user, where: { id, stepId: { in: stepIds } } }
}

export async function loader({ request, params }: LoaderFunctionArgs) {
	const { where } = await requireEditableParticipant(
		request,
		params.participantId,
	)
	return json(await loadParticipantInfo(where, 403))
}

export async function action({ request, params }: ActionFunctionArgs) {
	const { user, where } = await requireEditableParticipant(
		request,
		params.participantId,
	)

	const formData = await request.formData()
	checkHoneypot(formData)
	await validateCSRF(formData, request.headers)

	return saveParticipantInfo({
		request,
		formData,
		where,
		deniedStatus: 403,
		userId: user.id,
		redirectTo: `/validator/requests/${where.id}${new URL(request.url).search}`,
	})
}

export default function EditParticipantInfoDialog() {
	const { participant, titles, countries, issuingCountries, jobTitles } =
		useLoaderData<typeof loader>()
	const actionData = useActionData<typeof action>()
	const [searchParams] = useSearchParams()
	const paramsSuffix = searchParams.size ? '?' + searchParams.toString() : ''

	return (
		<ParticipantInfoEditor
			participant={participant}
			titles={titles}
			countries={countries}
			issuingCountries={issuingCountries}
			jobTitles={jobTitles}
			lastResult={actionData?.result}
			closeTo={`/validator/requests/${participant.id}${paramsSuffix}`}
		/>
	)
}

export function ErrorBoundary() {
	return (
		<GeneralErrorBoundary
			statusHandlers={{
				403: () => (
					<ErrorDisplay
						title="Access Denied"
						message="You are not authorized to edit this participant."
						redirectUrl="/validator/requests"
						errorCode={403}
					/>
				),
			}}
		/>
	)
}
