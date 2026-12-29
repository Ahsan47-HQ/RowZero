import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { api, ApiError, cache, post } from '../api/client'
import { paths, useMemberships, useOrg, useResource } from '../api/queries'
import { phases, type EventData, type Membership, type Organizer } from '../api/types'
import { Back, Dialog, Failure, Feedback, Field, Loading, Options, Submit } from '../components/ui'
import { dateText, eventZone } from '../events/format'
import Editor from './Editor'

const types = { IND: 'Individual', ORG: 'Organization' }
const approvals = { APR: 'Approved', REV: 'Revoked', UVF: 'Unverified' }
function OrganizerForm({ org }: { org?: Organizer }) {
  const navigate = useNavigate()
  const save = useMutation({
    mutationFn: (body: FormData) =>
      api<Organizer>(org ? paths.org(org.id) : '/api/auth/organizers/', {
        method: org ? 'PATCH' : 'POST',
        body: Object.fromEntries(body),
      }),
    onSuccess: async (data) => {
      cache.setQueryData([paths.org(data.id)], data)
      await cache.invalidateQueries({ queryKey: [paths.memberships] })
      if (!org) navigate('/organizers/' + data.id)
    },
  })
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate(new FormData(e.currentTarget))
      }}
    >
      <h2>{org ? 'Organizer details' : 'New organizer'}</h2>
      <Field label="Organizer name" required maxLength={200} name="name" defaultValue={org?.name} />
      <label>
        Account type
        <select name="type" defaultValue={org?.type}>
          <Options items={types} />
        </select>
      </label>
      <Feedback error={save.error} success={save.isSuccess ? 'Saved.' : ''} />
      <Submit busy={save.isPending}>{org ? 'Save changes' : 'Create organizer'}</Submit>
    </form>
  )
}
function MembershipEntry({ member: m }: { member: Membership }) {
  const accepted = m.status === 'A',
    org = useOrg(m.organizer, accepted)
  const accept = useMutation({
    mutationFn: () => post(paths.org(m.organizer) + 'memberships/accept/'),
    onSuccess: () => cache.invalidateQueries({ queryKey: [paths.memberships] }),
  })
  return (
    <div className="list-row">
      <div>
        <strong>{org.data?.name || 'Organizer #' + m.organizer}</strong>
        <p>
          {accepted
            ? (m.role === 'OWN' ? 'Owner' : 'Member') + ' · Membership #' + m.id
            : 'Pending invitation'}
        </p>
        <Feedback error={accept.error || org.error} />
      </div>
      {accepted ? (
        <Link className="outline" to={'/organizers/' + m.organizer}>
          Open organizer
        </Link>
      ) : (
        <button className="primary" disabled={accept.isPending} onClick={() => accept.mutate()}>
          Accept invitation
        </button>
      )}
    </div>
  )
}
function Team({ org }: { org: Organizer }) {
  const [target, set] = useState('')
  const prefix = paths.org(org.id) + 'memberships/'
  const invite = useMutation({
    mutationFn: (email: string) => post<Membership>(prefix + 'invite/', { email }),
  })
  const promote = useMutation({
    mutationFn: () => post(prefix + target + '/promote/'),
    onSuccess: () => set(''),
  })
  return (
    <section className="stack">
      <h2>Team</h2>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          invite.mutate(String(new FormData(e.currentTarget).get('email')))
        }}
      >
        <Field name="email" type="email" label="Member email" required />
        <Feedback
          error={invite.error}
          success={invite.data ? 'Invitation created · Membership #' + invite.data.id : ''}
        />
        <Submit busy={invite.isPending}>Invite member</Submit>
      </form>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          promote.reset()
          set(String(new FormData(e.currentTarget).get('id')))
        }}
      >
        <Field
          name="id"
          type="number"
          label="Accepted membership ID"
          min={1}
          required
          hint="Members can find this ID under Organizers."
        />
        {promote.isSuccess && <p role="status">Owner access granted.</p>}
        <button className="outline">Promote to owner</button>
      </form>
      {target && (
        <Dialog title="Grant owner access?" close={() => set('')} busy={promote.isPending}>
          <p>
            Membership #{target} will have full control of {org.name}, including publishing and
            cancellation.
          </p>
          <Feedback error={promote.error} />
          <button className="primary" disabled={promote.isPending} onClick={() => promote.mutate()}>
            Grant access
          </button>
        </Dialog>
      )}
    </section>
  )
}
function Application({ org }: { org: Organizer }) {
  const apply = useMutation({
    mutationFn: (form: HTMLFormElement) =>
      post(paths.org(org.id) + 'applications/', Object.fromEntries(new FormData(form))),
    onSuccess: (_, form) => form.reset(),
  })
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        apply.mutate(e.currentTarget)
      }}
    >
      <h2>Verification</h2>
      <p>Approval is required to publish events.</p>
      <label>
        Document type
        <select name="mode_of_verification">
          <Options
            items={{ PP: 'Passport', AC: 'Aadhaar card', DL: 'Driving licence', BL: 'Business licence' }}
          />
        </select>
      </label>
      <Field
        type="password"
        autoComplete="off"
        label="Verification reference"
        name="verification_reference"
        maxLength={128}
        required
      />
      <Feedback
        error={apply.error}
        success={apply.isSuccess ? 'Application submitted for review.' : ''}
      />
      <Submit busy={apply.isPending || apply.isSuccess}>Submit for review</Submit>
    </form>
  )
}
function Dashboard({ member }: { member: Membership }) {
  const id = member.organizer,
    org = useOrg(id),
    owner = member.role === 'OWN',
    events = useResource<EventData[]>(paths.managed(id))
  const base = '/organizers/' + id
  if (org.isPending) return <Loading />
  if (org.error) return <Failure error={org.error} retry={org.refetch} />
  return (
    <>
      <Back to="/organizers">All organizers</Back>
      <h1>{org.data.name}</h1>
      <p>
        {approvals[org.data.approval_status]} · {owner ? 'Owner' : 'Member'}
      </p>
      <div className="spread section-heading">
        <h2>Events</h2>
        {owner && (
          <Link className="primary" to={base + '/events/new'}>
            Create event
          </Link>
        )}
      </div>
      {events.error ? (
        <Failure error={events.error} retry={events.refetch} />
      ) : events.data ? (
        events.data.length ? (
          events.data.map((e) => (
            <Link key={e.id} className="list-row" to={base + '/events/' + e.id}>
              <div>
                <strong>{e.title || 'Draft #' + e.id}</strong>
                <p>
                  {e.starts_at ? dateText(e.starts_at, true, eventZone(e.timezone)) : 'Date undecided'}
                </p>
              </div>
              {phases[e.status]} →
            </Link>
          ))
        ) : (
          <p>No events yet.</p>
        )
      ) : (
        <Loading />
      )}
      {owner && (
        <div className="form-grid">
          <OrganizerForm org={org.data} />
          <Team org={org.data} />
          {org.data.approval_status !== 'APR' && <Application org={org.data} />}
        </div>
      )}
    </>
  )
}
export default function Organizers() {
  const { orgId, eventId } = useParams(),
    memberships = useMemberships()
  if (memberships.isPending) return <Loading />
  if (memberships.error) return <Failure error={memberships.error} retry={memberships.refetch} />
  const member = memberships.data.find((m) => String(m.organizer) === orgId && m.status === 'A')
  if (orgId && !member)
    return (
      <Failure error={new ApiError(403, 'You need an accepted membership to open this organizer.')} />
    )
  return (
    <section className="page">
      {member ? (
        eventId ? (
          <Editor key={orgId + ':' + eventId} member={member} eventId={eventId} />
        ) : (
          <Dashboard member={member} />
        )
      ) : (
        <>
          <h1>Organizers</h1>
          {memberships.data.map((m) => (
            <MembershipEntry member={m} key={m.id} />
          ))}
          <div className="form-grid">
            <OrganizerForm />
          </div>
        </>
      )}
    </section>
  )
}
