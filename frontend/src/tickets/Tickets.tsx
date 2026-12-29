import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, Printer } from 'lucide-react'
import { LazyMotion, domAnimation, useReducedMotion } from 'motion/react'
import * as m from 'motion/react-m'
import { useAvailability, useEvent, useEvents, useTickets } from '../api/queries'
import type { Booking, EventSummary } from '../api/types'
import { Back, BrandLogo, Dialog, Empty, Failure, Feedback, Loading, Zero } from '../components/ui'
import { clock, dateText, upcoming, useNow } from '../events/format'
import { Metadata, Photo } from '../events/Media'
import { status, useBookingAction } from './booking'

type PassProps = { booking: Booking; event?: EventSummary; now: number }
function Ticket({ booking: b, event, now, detail = false }: { detail?: boolean } & PassProps) {
  const state = status(b, now)
  return (
    <article className="pass ticket">
      <Photo event={event} priority={detail} />
      <div className="pass-info">
        <span className="eyebrow">{state}</span>
        <h2>{b.event_title?.trim() || event?.title || 'Event #' + b.event}</h2>
        {event ? <Metadata event={event} /> : <p>Event details unavailable</p>}
      </div>
      <div className="stub">
        <Zero large />
        {detail && <BrandLogo />}
        <strong>
          {b.tickets} {b.tickets === 1 ? 'ticket' : 'tickets'}
        </strong>
        {detail ? (
          <span className="mono">Booking #{b.id}</span>
        ) : (
          <Link to={'/tickets/' + b.id} className="primary">
            {state === 'On hold'
              ? 'Review hold'
              : state === 'Confirmed'
                ? 'View ticket'
                : 'View details'}
            <ArrowUpRight />
          </Link>
        )}
      </div>
    </article>
  )
}
function TicketDetail(props: PassProps) {
  const { booking: b, now } = props
  const details = useEvent(b.event, b.event_status === 'PUB')
  const event = b.event_status === 'PUB' ? (details.data ?? props.event) : undefined
  const navigate = useNavigate(),
    reduced = useReducedMotion()
  const [cancel, ask] = useState(false)
  const state = status(b, now),
    open = event && upcoming(event, now)
  const seats = useAvailability(b.event, !!open && b.seats.length > 0)
  const { mutation, submit, uncertain } = useBookingAction(b.event, () => ask(false))
  const hold = state === 'On hold',
    confirmed = state === 'Confirmed'
  const disabled = mutation.isPending || uncertain
  const act = (name: string) => submit({ action: b.id + '/' + name + '/' })
  if (!event && b.event_status === 'PUB' && details.isPending) return <Loading />
  return (
    <section className="digital">
      <Back to="/tickets">My tickets</Back>
      <h1 aria-live="polite">
        {confirmed ? 'Your booking is confirmed.' : hold ? 'Review booking' : state}
      </h1>
      <LazyMotion features={domAnimation}>
        <m.div
          key={state}
          initial={reduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
        >
          <Ticket {...props} event={event} detail />
        </m.div>
      </LazyMotion>
      {!event && details.error && <Failure error={details.error} retry={details.refetch} />}
      <div className="stack receipt">
        <p>
          Created {dateText(b.created_at)} · {clock(b.created_at)}
        </p>
        {b.seats.length > 0 && (
          <p>
            Seats ·{' '}
            {b.seats
              .map((id) => {
                const seat = seats.data?.find((s) => s.id === id)
                return seat ? [seat.section, seat.row, seat.label].join(' / ') : 'ID ' + id
              })
              .join(', ')}
          </p>
        )}
        {hold && b.expires_at && (
          <p role="status">
            Your hold ends at {clock(b.expires_at)} on {dateText(b.expires_at)}. Confirm to complete your
            booking.
          </p>
        )}
        {hold && !open && <p>We can’t confirm this hold while the event is unavailable.</p>}
        {uncertain ? (
          <p role="alert">
            We couldn’t verify the result.{' '}
            <button className="text-link" onClick={() => navigate('/tickets')}>
              Check my tickets
            </button>
          </p>
        ) : (
          !cancel && <Feedback error={mutation.error} />
        )}
        <div className="actions">
          {hold && open && (
            <button className="primary" disabled={disabled} onClick={() => act('confirm')}>
              {mutation.isPending ? 'Processing…' : 'Confirm booking'}
            </button>
          )}
          {confirmed && (
            <button className="primary" onClick={() => window.print()}>
              <Printer />
              Print ticket
            </button>
          )}
          {event && (
            <Link className="outline" to={'/events/' + event.id}>
              Event details
            </Link>
          )}
          {(hold || confirmed) && (
            <button
              className="danger"
              disabled={disabled}
              onClick={() => {
                mutation.reset()
                ask(true)
              }}
            >
              {hold ? 'Release hold' : 'Cancel booking'}
            </button>
          )}
        </div>
      </div>
      {cancel && (
        <Dialog
          title={hold ? 'Release your hold?' : 'Cancel this booking?'}
          close={() => ask(false)}
          busy={mutation.isPending}
        >
          <p>This releases all tickets in booking #{b.id}. You can’t undo this action.</p>
          {uncertain ? (
            <Link to="/tickets">Check the result in My tickets</Link>
          ) : (
            <Feedback error={mutation.error} />
          )}
          <div className="actions">
            <button className="outline" disabled={mutation.isPending} onClick={() => ask(false)}>
              Go back
            </button>
            <button className="primary destructive" disabled={disabled} onClick={() => act('cancel')}>
              {hold ? 'Release tickets' : 'Yes, cancel booking'}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  )
}
export default function Tickets() {
  const { id } = useParams()
  const tickets = useTickets(),
    events = useEvents(!id),
    now = useNow()
  const [params, set] = useSearchParams()
  if (tickets.isPending || (!id && events.isPending)) return <Loading />
  if (tickets.error) return <Failure error={tickets.error} retry={tickets.refetch} />
  const lookup = new Map(events.data?.map((e) => [e.id, e]))
  const list = tickets.data.map((booking) => ({ booking, event: lookup.get(booking.event), now }))
  const notice = events.error && <Failure error={events.error} retry={events.refetch} />
  if (id) {
    const item = list.find((p) => String(p.booking.id) === id)
    return item ? (
      <>
        <TicketDetail key={id} {...item} />
      </>
    ) : (
      <Empty title="Booking not found">
        <Link className="primary" to="/tickets">
          My tickets
        </Link>
      </Empty>
    )
  }
  const groups: Record<string, PassProps[]> = {
    Upcoming: [],
    Past: [],
    Cancelled: [],
    Expired: [],
    Unavailable: [],
  }
  for (const item of list) {
    const state = status(item.booking, now)
    const key = state.includes('ancelled')
      ? 'Cancelled'
      : state === 'Expired'
        ? 'Expired'
        : !item.event
          ? 'Unavailable'
          : upcoming(item.event, now)
            ? 'Upcoming'
            : 'Past'
    groups[key].push(item)
  }
  const tabs = Object.keys(groups).filter((k) => k !== 'Unavailable' || groups[k].length)
  const tab = tabs.find((k) => k === params.get('tab')) || 'Upcoming'
  return (
    <section className="page">
      <h1>My tickets</h1>
      {notice}
      <div className="tabs">
        {tabs.map((k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => set({ tab: k })}>
            {k} ({groups[k].length})
          </button>
        ))}
      </div>
      {groups[tab].length ? (
        groups[tab].map((item) => <Ticket key={item.booking.id} {...item} />)
      ) : (
        <Empty
          title={
            !list.length ? 'Your first ticket is waiting.' : 'No ' + tab.toLowerCase() + ' tickets.'
          }
        >
          <Link to="/" className="primary">
            Explore events
          </Link>
        </Empty>
      )}
    </section>
  )
}
