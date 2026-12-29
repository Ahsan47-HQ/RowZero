import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowRight, Minus, Plus } from 'lucide-react'
import { demo, ApiError, useSignedIn } from '../api/client'
import { useAvailability, useCustomer, useEvent, useTickets } from '../api/queries'
import { categories, kinds, modes, seating, type AvailableSeat, type EventDetail } from '../api/types'
import { Back, Empty, Failure, Feedback, Loading, Zero } from '../components/ui'
import { status, useBookingAction } from '../tickets/booking'
import { Metadata, Photo } from './Media'
import { eventTime, upcoming, useNow } from './format'

function Seats({
  seats,
  selected,
  set,
}: {
  seats: AvailableSeat[]
  selected: number[]
  set: (ids: number[]) => void
}) {
  const rows = new Map<string, AvailableSeat[]>()
  for (const seat of seats) {
    const key = JSON.stringify([seat.section, seat.row])
    if (!rows.has(key)) rows.set(key, [])
    rows.get(key)!.push(seat)
  }
  return (
    <div className="seat-layout stack">
      {Array.from(rows, ([key, row]) => (
        <fieldset key={key}>
          <legend>
            {row[0].section} · Row {row[0].row}
          </legend>
          <div className="actions">
            {row.map((s) => (
              <button
                type="button"
                key={s.id}
                disabled={!s.available}
                aria-pressed={selected.includes(s.id)}
                onClick={() =>
                  set(
                    selected.includes(s.id) ? selected.filter((id) => id !== s.id) : [...selected, s.id],
                  )
                }
              >
                {s.label}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  )
}
function Selection({
  event,
  action,
}: {
  event: EventDetail
  action: ReturnType<typeof useBookingAction>
}) {
  const [amount, set] = useState(1),
    [selected, choose] = useState<number[]>([])
  const assigned = event.seating_mode === 'ASG',
    availability = useAvailability(event.id, assigned)
  const { mutation, submit } = action
  const seats = availability.data || []
  const valid = seats.filter((s) => s.available && selected.includes(s.id)).map((s) => s.id)
  const count = assigned ? valid.length : amount
  const limit = event.remaining_tickets ?? event.capacity
  const tooMany = !assigned && limit != null && amount > limit
  if (assigned && availability.isPending) return <Loading />
  if (assigned && availability.error)
    return <Failure error={availability.error} retry={availability.refetch} />
  if (assigned && !seats.some((s) => s.available))
    return (
      <>
        <p>No seats are available right now.</p>
        <button className="outline" onClick={() => availability.refetch()}>
          Refresh seats
        </button>
      </>
    )
  return (
    <>
      <fieldset disabled={mutation.isPending}>
        {assigned ? (
          <>
            <legend>Choose available seats</legend>
            <Seats seats={seats} selected={valid} set={choose} />
            {valid.length > 0 && (
              <p className="mt-3">
                Selected seats &middot;{' '}
                {seats
                  .filter((s) => valid.includes(s.id))
                  .map((s) => [s.section, s.row, s.label].join(' / '))
                  .join(', ')}
              </p>
            )}
            {valid.length !== selected.length && (
              <p role="alert">Some selected seats are no longer available.</p>
            )}
          </>
        ) : (
          <div className="spread">
            <strong>Quantity</strong>
            <div className="quantity">
              <button aria-label="Remove ticket" disabled={amount <= 1} onClick={() => set(amount - 1)}>
                <Minus />
              </button>
              <output>{amount}</output>
              <button
                aria-label="Add ticket"
                disabled={limit != null && amount >= limit}
                onClick={() => set(amount + 1)}
              >
                <Plus />
              </button>
            </div>
          </div>
        )}
      </fieldset>
      <div className="tear" />
      <div className="spread">
        <h3>Total tickets</h3>
        <strong>{count}</strong>
      </div>
      <p>Continue to place a temporary hold. You’ll review your booking before confirming.</p>
      {tooMany && <p>Reduce the quantity to match the spots left.</p>}
      <button
        className="primary"
        disabled={!count || tooMany || mutation.isPending || availability.isRefetching}
        onClick={() =>
          submit({
            body: { event_id: event.id, ...(assigned ? { seat_ids: valid } : { tickets: amount }) },
          })
        }
      >
        {mutation.isPending ? 'Checking availability…' : 'Continue to booking'} <ArrowRight />
      </button>
    </>
  )
}
function BookingPanel({ event }: { event: EventDetail }) {
  const signed = useSignedIn(),
    customer = useCustomer(),
    bookings = useTickets(),
    now = useNow()
  const navigate = useNavigate()
  const action = useBookingAction(event.id, (b) => navigate('/tickets/' + b.id))
  const remaining = event.remaining_tickets
  const existing = bookings.data?.filter((b) => b.event === event.id)
  const hold = existing?.find((b) => status(b, now) === 'On hold')
  const confirmed = existing?.find((b) => status(b, now) === 'Confirmed')
  const next = '?next=' + encodeURIComponent('/events/' + event.id)
  function content() {
    if (!upcoming(event, now)) return <p>This event has ended. Booking is closed.</p>
    if (hold)
      return (
        <Link className="primary" to={'/tickets/' + hold.id}>
          Review existing hold <ArrowRight />
        </Link>
      )
    if (action.uncertain)
      return (
        <div className="stack">
          <p role="alert">We couldn’t verify your hold. Check your tickets before trying again.</p>
          <Link className="primary" to="/tickets">
            Check my tickets
          </Link>
        </div>
      )
    if (remaining === 0) return <p role="status">Sold out</p>
    if (event.seating_mode === 'GEN' && event.capacity == null && remaining == null)
      return <p>Booking is unavailable for this event.</p>
    if (demo) return <p>Booking is unavailable for sample events.</p>
    if (!signed)
      return (
        <Link className="primary" to={'/login' + next}>
          Sign in to book <ArrowRight />
        </Link>
      )
    if (customer.isPending || bookings.isPending) return <Loading />
    if (customer.error) return <Failure error={customer.error} retry={customer.refetch} />
    if (bookings.error) return <Failure error={bookings.error} retry={bookings.refetch} />
    if (!customer.data)
      return (
        <Link className="primary" to={'/account' + next}>
          Set up booking profile <ArrowRight />
        </Link>
      )
    return <Selection event={event} action={action} />
  }
  return (
    <aside className="booking stack">
      <Zero />
      <h2>Select tickets</h2>
      <div className="spread">
        <span>{seating[event.seating_mode]}</span>
        {remaining != null && upcoming(event, now) && (
          <strong aria-live="polite">
            {remaining} {event.seating_mode === 'GEN' ? 'spot' : 'seat'}
            {remaining === 1 ? '' : 's'} left
          </strong>
        )}
      </div>
      {!action.uncertain && <Feedback error={action.mutation.error} />}
      {confirmed && (
        <Link className="text-link" to={'/tickets/' + confirmed.id}>
          Already booked · View ticket
        </Link>
      )}
      {content()}
    </aside>
  )
}
export default function Details() {
  const { id } = useParams()
  const location = useLocation()
  const query = useEvent(id && /^[1-9]\d*$/.test(id) ? Number(id) : 0)
  const event = query.data
  if (query.isPending) return <Loading />
  if (query.isError && !(query.error instanceof ApiError && query.error.status === 404))
    return <Failure error={query.error} retry={query.refetch} />
  if (query.isError || !event)
    return (
      <Empty title="Event unavailable">
        <p>This event may no longer be published.</p>
        <Link to="/" className="primary">
          All events
        </Link>
      </Empty>
    )
  return (
    <>
      <Back to={location.state?.back || '/'}>All events</Back>
      <article className="details">
        <section>
          <Photo event={event} priority />
          <h1>{event.title}</h1>
          <Metadata event={event} includeViewer />
        </section>
        <BookingPanel key={id} event={event} />
        <section className="about stack">
          <h2>About the event</h2>
          <p className="whitespace-pre-line">{event.description}</p>
          <p>
            {[categories[event.supercategory], kinds[event.subcategory], modes[event.event_mode]]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {event.ends_at && (
            <p>
              Ends{' '}
              <time dateTime={event.ends_at}>
                {eventTime(event.ends_at, event.timezone, false, true)}
              </time>
            </p>
          )}
          {event.country && <p>{event.country}</p>}
          {/^https?:\/\//i.test(event.directions_link) && (
            <a
              className="text-link"
              rel="noopener noreferrer"
              target="_blank"
              href={event.directions_link}
            >
              Get directions ↗
            </a>
          )}
        </section>
      </article>
    </>
  )
}
