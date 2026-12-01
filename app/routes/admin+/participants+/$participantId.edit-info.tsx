import { ActionFunctionArgs, json, LoaderFunctionArgs } from '@remix-run/node'
import { useActionData, useLoaderData, useSearchParams } from '@remix-run/react'
import { ErrorDisplay, GeneralErrorBoundary } from '~/components/error-boundary'
import { ParticipantInfoEditor } from '~/components/participant-info-editor'
import { requireUserWithRoles } from '~/utils/auth.server'
import { validateCSRF } from '~/utils/csrf.server'
import { checkHoneypot } from '~/utils/honeypot.server'
import { invariantResponse } from '~/utils/misc'
import {
	loadParticipantInfo,
	saveParticipantInfo,
} from '~/utils/participant-info.server'

export async function loader({ request, params }: LoaderFunctionArgs) {
	await requireUserWithRoles(request, ['admin', 'tenant'])
	invariantResponse(params.participantId, 'Participant ID required')

	return json(await loadParticipantInfo({ id: params.participantId }, 404))
}

export async function action({ request, params }: ActionFunctionArgs) {
	const user = await requireUserWithRoles(request, ['admin', 'tenant'])
	const { participantId } = params
	invariantResponse(participantId, 'Participant ID required')

	const formData = await request.formData()
	checkHoneypot(formData)
	await validateCSRF(formData, request.headers)

	return saveParticipantInfo({
		request,
		formData,
		where: { id: participantId },
		deniedStatus: 404,
		userId: user.id,
		redirectTo: `/admin/participants/${participantId}${new URL(request.url).search}`,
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
			closeTo={`/admin/participants/${participant.id}${paramsSuffix}`}
		/>
	)
}

export function ErrorBoundary() {
	return (
		<GeneralErrorBoundary
			statusHandlers={{
				404: () => (
					<ErrorDisplay
						title="Participant Not Found"
						message="The participant you're looking for does not exist."
						redirectUrl="/admin/participants"
						errorCode={404}
					/>
				),
			}}
		/>
	)
}
