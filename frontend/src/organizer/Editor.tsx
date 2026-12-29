import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'
import { api, cache, ApiError } from '../api/client'
import { paths, useOrg, useResource } from '../api/queries'
import {
  categories,
  groups,
  kinds,
  modes,
  seating,
  phases,
  type EventData,
  type Membership,
} from '../api/types'
import {
  Back,
  Dialog,
  Empty,
  Failure,
  Feedback,
  Field,
  Loading,
  Options,
  Submit,
} from '../components/ui'
import { eventZone, localDate } from '../events/format'
import { Temporal } from '@js-temporal/polyfill'
import SeatSetup from './SeatSetup'
type Values = Omit<EventData, 'id' | 'status' | 'organizer' | 'capacity' | 'starts_at' | 'ends_at'> & {
  capacity: string
  timezone: string
  starts_at: string
  ends_at: string
}
const zones = Array.from(new Set(['Asia/Kolkata', 'UTC', ...Intl.supportedValuesOf('timeZone')]))
function initial(e?: EventData): Partial<Values> {
  const timezone = e ? eventZone(e.timezone) : 'Asia/Kolkata'
  return {
    title: e?.title || '',
    description: e?.description || '',
    tags: e?.tags || [],
    subcategory: e?.subcategory || '',
    supercategory: e?.supercategory || '',
    timezone,
    starts_at: e?.starts_at ? localDate(e.starts_at, timezone) : '',
    ends_at: e?.ends_at ? localDate(e.ends_at, timezone) : '',
    capacity: e?.capacity?.toString() || '',
    seating_mode: e?.seating_mode || 'GEN',
    event_mode: e?.event_mode || 'OFL',
    venue: e?.venue || '',
    country: e?.country || '',
    city: e?.city || '',
    meeting_link: e?.meeting_link || '',
    directions_link: e?.directions_link || '',
  }
}
function scheduledInstant(
  value: string,
  zone: string,
  original: string | null | undefined,
  label: string,
) {
  if (!value) return null
  const wallTime = Temporal.PlainDateTime.from(value)
  // A datetime-local control loses subsecond precision and the offset during a repeated hour.
  if (original && wallTime.equals(localDate(original, zone))) return original
  try {
    return wallTime.toZonedDateTime(zone, { disambiguation: 'reject' }).toInstant().toString()
  } catch {
    throw new ApiError(
      400,
      label + ' time is skipped or occurs twice in ' + zone + '. Choose a different time.',
    )
  }
}
function payload(v: Values, draft: boolean, previous?: EventData) {
  if (!v.timezone || eventZone(v.timezone) !== v.timezone)
    throw new ApiError(400, 'Enter a valid IANA time zone, such as Asia/Kolkata.')
  const { capacity, starts_at, ends_at, ...data } = v
  return {
    ...data,
    starts_at: scheduledInstant(starts_at, v.timezone, previous?.starts_at, 'Start'),
    ends_at: scheduledInstant(ends_at, v.timezone, previous?.ends_at, 'End'),
    ...(draft && v.seating_mode === 'GEN' ? { capacity: capacity ? Number(capacity) : null } : {}),
    ...(v.event_mode === 'ONL' ? { city: '', country: '', directions_link: '' } : {}),
    ...(v.event_mode === 'OFL' ? { meeting_link: '' } : {}),
  }
}
type Action = 'publish' | 'cancel' | 'delete'
function EditorForm({
  event,
  member,
  approved,
}: {
  event?: EventData
  member: Membership
  approved: boolean
}) {
  const org = member.organizer,
    list = paths.managed(org),
    path = event ? list + event.id + '/' : list,
    back = '/organizers/' + org
  const navigate = useNavigate(),
    [action, ask] = useState<Action>()
  const draft = !event || event.status === 'DFT',
    owner = member.role === 'OWN',
    editable = owner && event?.status !== 'CXL'
  const {
    register,
    watch,
    handleSubmit,
    setValue,
    reset,
    formState: { isDirty },
  } = useForm<Values>({ defaultValues: initial(event) })
  const category = watch('supercategory'),
    mode = watch('event_mode'),
    assigned = watch('seating_mode') === 'ASG'
  const mutate = useMutation({
    mutationFn: ({ values, action }: { values?: Values; action?: Action }) =>
      api<EventData | undefined>(action && action !== 'delete' ? path + action + '/' : path, {
        method: action === 'delete' ? 'DELETE' : action || !event ? 'POST' : 'PATCH',
        body: values ? payload(values, draft, event) : undefined,
      }),
    onSuccess: async (result, input) => {
      ask(undefined)
      if (result) {
        cache.setQueryData([list + result.id + '/'], result)
        reset(initial(result))
        if (!event) navigate(back + '/events/' + result.id, { replace: true })
      } else if (input.action === 'delete') navigate(back, { replace: true })
      await Promise.all(
        [
          list,
          paths.events,
          paths.tickets,
          ...(event ? [paths.event(event.id), paths.seats(event.id)] : []),
        ].map((key) => cache.invalidateQueries({ queryKey: [key] })),
      )
    },
  })
  function confirm(choice: Action) {
    mutate.reset()
    ask(choice)
  }
  return (
    <>
      <Back to={back}>Organizer events</Back>
      <h1>{event?.title || (!event ? 'Create event' : 'Untitled event')}</h1>
      <p>
        {event ? phases[event.status] : 'New draft'} ·{' '}
        {editable ? 'Save changes before publishing.' : 'Read only'}
      </p>
      <form className="stack editor" onSubmit={handleSubmit((values) => mutate.mutate({ values }))}>
        <fieldset disabled={!editable || mutate.isPending} className="stack">
          <h2>Event details</h2>
          <Field label="Event name" maxLength={200} {...register('title')} />
          <label>
            Description
            <textarea rows={3} maxLength={500} {...register('description')} />
          </label>
          <div className="fields">
            <label>
              Category
              <select {...register('supercategory', { onChange: () => setValue('subcategory', '') })}>
                <option value="">Choose category</option>
                <Options items={categories} />
              </select>
            </label>
            <label>
              Event type
              <select {...register('subcategory')}>
                <option value="">Choose type</option>
                <Options items={groups[category] || kinds} />
              </select>
            </label>
          </div>
          <details>
            <summary>Tags ({watch('tags').length}) · Choose at least one before publishing</summary>
            <div className="tags">
              {Object.entries(kinds).map(([code, name]) => (
                <label key={code}>
                  <input type="checkbox" value={code} {...register('tags')} />
                  {name}
                </label>
              ))}
            </div>
          </details>
          <h2>Time and place</h2>
          <Field
            label="Event time zone"
            required
            list="event-zones"
            maxLength={63}
            hint="Enter both times in this zone. Changing the zone reinterprets the displayed times."
            {...register('timezone')}
          />
          <datalist id="event-zones">
            {zones.map((zone) => (
              <option key={zone} value={zone} />
            ))}
          </datalist>
          <div className="fields">
            <Field type="datetime-local" step={1} label="Starts" {...register('starts_at')} />
            <Field type="datetime-local" step={1} label="Ends" {...register('ends_at')} />
            <label>
              Format
              <select {...register('event_mode')}>
                <Options items={modes} />
              </select>
            </label>
            <Field label="Venue" maxLength={300} {...register('venue')} />
            {mode !== 'ONL' && (
              <>
                <Field label="City" maxLength={200} {...register('city')} />
                <Field label="Country" maxLength={200} {...register('country')} />
                <Field
                  label="Directions link"
                  type="url"
                  maxLength={500}
                  {...register('directions_link')}
                />
              </>
            )}
            {mode !== 'OFL' && (
              <Field
                label="Meeting link"
                hint="Private. Excluded from public event details."
                type="url"
                maxLength={500}
                {...register('meeting_link')}
              />
            )}
          </div>
          <h2>Admission</h2>
          <div className="fields">
            <label>
              Seating
              <select disabled={!draft} {...register('seating_mode')}>
                <Options items={seating} />
              </select>
            </label>
            {assigned ? (
              <p>Capacity comes from the seat layout. Save a draft to configure rows.</p>
            ) : (
              <Field
                type="number"
                min={0}
                readOnly={!draft}
                label="Capacity"
                {...register('capacity')}
              />
            )}
          </div>
        </fieldset>
        {!action && (
          <Feedback
            error={mutate.error}
            success={mutate.isSuccess && !isDirty ? 'Event updated.' : ''}
          />
        )}
        {editable && (
          <div className="actions">
            <Submit busy={mutate.isPending}>{draft ? 'Save draft' : 'Save event'}</Submit>
            {event && draft && (
              <>
                <button
                  type="button"
                  disabled={!approved || isDirty || mutate.isPending}
                  className="outline"
                  onClick={() => confirm('publish')}
                >
                  Publish
                </button>
                <button type="button" className="danger" onClick={() => confirm('delete')}>
                  Delete draft
                </button>
              </>
            )}
            {!draft && (
              <button type="button" className="danger" onClick={() => confirm('cancel')}>
                Cancel event
              </button>
            )}
          </div>
        )}
        {!approved && draft && <p>Organizer approval is required before publication.</p>}
      </form>
      {event?.seating_mode === 'ASG' && <SeatSetup path={path} editable={editable && draft} />}
      {action && (
        <Dialog
          title={{ publish: 'Publish event?', delete: 'Delete draft?', cancel: 'Cancel event?' }[action]}
          busy={mutate.isPending}
          close={() => ask(undefined)}
        >
          <p>
            {action === 'publish'
              ? 'This makes the saved event public and locks capacity and seating mode.'
              : 'This cannot be undone. Unsaved changes will be lost.'}
          </p>
          <Feedback error={mutate.error} />
          <button
            className={'primary ' + (action === 'publish' ? '' : 'destructive')}
            disabled={mutate.isPending}
            onClick={() => mutate.mutate({ action })}
          >
            Confirm {action}
          </button>
        </Dialog>
      )}
    </>
  )
}
export default function Editor({ member, eventId }: { member: Membership; eventId: string }) {
  const create = eventId === 'new',
    org = useOrg(member.organizer),
    valid = /^[1-9]\d*$/.test(eventId)
  const event = useResource<EventData>(paths.managed(member.organizer) + eventId + '/', valid)
  if (create ? member.role !== 'OWN' : !valid) return <Empty title="Event unavailable" />
  if (org.error) return <Failure error={org.error} retry={org.refetch} />
  if (event.error) return <Failure error={event.error} retry={event.refetch} />
  if (org.isPending || (!create && event.isPending)) return <Loading />
  return <EditorForm event={event.data} member={member} approved={org.data.approval_status === 'APR'} />
}
