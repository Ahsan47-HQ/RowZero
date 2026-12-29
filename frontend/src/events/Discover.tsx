import { useState, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react'
import { categories, kinds, modes, seating, type EventSummary } from '../api/types'
import { useEvents } from '../api/queries'
import { Empty, Failure, Dialog, Field, Loading, Options, Zero } from '../components/ui'
import { Photo, Metadata } from './Media'
import { clock, eventZone, filtered, localDate, upcoming } from './format'

function Spotlight({ events, back }: { events: EventSummary[]; back: string }) {
  const [index, set] = useState(0),
    start = useRef(0)
  const count = events.length,
    current = index % count,
    event = events[current]
  function step(n: number) {
    set((i) => (i + n + count) % count)
  }
  return (
    <section
      className="spot ticket"
      aria-label="In the spotlight"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') step(1)
        if (e.key === 'ArrowLeft') step(-1)
      }}
      onTouchStart={(e) => (start.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        const diff = start.current - e.changedTouches[0].clientX
        if (Math.abs(diff) > 65) step(Math.sign(diff))
      }}
    >
      <Photo key={event.id} event={event} priority />
      <div className="stub">
        <Zero large />
        <div className="spread">
          <span className="eyebrow">
            <Zero /> In the spotlight
          </span>
          {count > 1 && (
            <div className="counter">
              <button aria-label="Previous event" onClick={() => step(-1)}>
                <ChevronLeft />
              </button>
              {String(current + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
              <button aria-label="Next event" onClick={() => step(1)}>
                <ChevronRight />
              </button>
            </div>
          )}
        </div>
        <div aria-live="polite">
          <div key={event.id} className="fade">
            <h2 className={event.title.length > 22 ? 'long' : ''}>{event.title}</h2>
            <Metadata event={event} compact />
          </div>
        </div>
        <Link className="primary" state={{ back }} to={'/events/' + event.id}>
          View event <ArrowUpRight />
        </Link>
      </div>
    </section>
  )
}
function Card({ event, back }: { event: EventSummary; back: string }) {
  const zone = eventZone(event.timezone)
  const date = event.starts_at && new Date(event.starts_at)
  const tags = event.tags
    ?.map((t) => kinds[t] || t)
    .sort((a, b) => a.localeCompare(b, 'en'))
    .join(' · ')
  return (
    <article className="event-card">
      <Photo event={event} />
      <div className="card-data">
        {date && (
          <time dateTime={event.starts_at!}>
            <span>{date.toLocaleString('en-US', { month: 'short', timeZone: zone })}</span>
            {date.toLocaleString('en-US', { day: '2-digit', timeZone: zone })}
          </time>
        )}
        <div>
          <h2>{event.title || 'Untitled event'}</h2>
          <p>{event.starts_at ? clock(event.starts_at, zone) : 'Time to be announced'}</p>
          <div className="card-footer">
            {tags && <p>{tags}</p>}
            <Link className="more-info" state={{ back }} to={'/events/' + event.id}>
              More info<span className="sr-only"> about {event.title}</span>
              <ArrowUpRight aria-hidden />
            </Link>
          </div>
          {!upcoming(event) && <small>Ended</small>}
        </div>
      </div>
    </article>
  )
}
export default function Discover() {
  const query = useEvents(),
    [params, set] = useSearchParams(),
    [panel, open] = useState('')
  if (query.isPending) return <Loading grid />
  if (query.isError) return <Failure error={query.error} retry={query.refetch} />
  const results = filtered(query.data, params),
    back = '/?' + params
  const spotlight = results
    .filter((e) => upcoming(e) && e.starts_at && e.title)
    .sort((a, b) => b.id - a.id)
    .slice(0, 4)
  // Keep the initial spotlight in the catalogue, after the other events on the default view.
  if (results.length > 4 && spotlight.length && !params.get('order') && !params.get('q')) {
    const lead = spotlight[0]
    results.splice(results.indexOf(lead), 1)
    results.push(lead)
  }
  const date = params.get('date')
  function change(values: Record<string, string>) {
    const next = new URLSearchParams(params)
    Object.entries(values).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)))
    set(next)
    open('')
  }
  const filters = ['mode', 'kind', 'seating', 'period', 'order'].filter((k) => params.get(k)).length
  return (
    <>
      {spotlight.length > 0 && <Spotlight key={params.toString()} events={spotlight} back={back} />}
      <section className="explore" aria-busy={query.isFetching}>
        <div className="spread">
          <h1>Explore events</h1>
          <div className="actions">
            <button className="outline" onClick={() => open('Choose date')}>
              {date || 'Any date'}
              <ChevronDown size={16} />
            </button>
            <button className="outline" onClick={() => open('Filters')}>
              <SlidersHorizontal />
              Filters{filters > 0 ? ' (' + filters + ')' : ''}
            </button>
          </div>
        </div>
        <div className="tabs" role="group" aria-label="Event categories">
          {Object.entries({ '': 'All events', ...categories }).map(([code, name]) => (
            <button
              key={code}
              aria-pressed={(params.get('category') || '') === code}
              onClick={() => change({ category: code })}
            >
              {name}
            </button>
          ))}
        </div>
        {Array.from(params.keys()).some((key) => key !== 'city') && (
          <div className="spread results">
            <p>
              {results.length} {results.length === 1 ? 'event' : 'events'}{' '}
              {params.get('q') && 'for “' + params.get('q') + '”'}{' '}
              {params.get('city') && 'in ' + params.get('city')}
            </p>
            <button className="text-link" onClick={() => set({})}>
              Clear all
            </button>
          </div>
        )}
        {results.length ? (
          <div className="grid-events">
            {results.map((e) => (
              <Card key={e.id} event={e} back={back} />
            ))}
          </div>
        ) : (
          <Empty title={params.size ? 'No events match those filters.' : 'No upcoming events yet.'}>
            {params.size ? (
              <button className="outline" onClick={() => set({})}>
                Clear filters
              </button>
            ) : (
              <p>Check back for newly published events.</p>
            )}
          </Empty>
        )}
      </section>
      {panel && (
        <Dialog title={panel} close={() => open('')}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              change(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>)
            }}
          >
            {panel === 'Filters' ? (
              <>
                {Object.entries({
                  kind: kinds,
                  mode: modes,
                  seating,
                  period: { past: 'Past events' },
                  order: { earliest: 'Earliest first', latest: 'Latest first', name: 'Event name' },
                }).map(([key, items], i) => (
                  <label key={key}>
                    {['Event type or tag', 'Format', 'Seating', 'When', 'Sort by'][i]}
                    <select name={key} defaultValue={params.get(key) || ''}>
                      <option value="">
                        {i === 3 ? 'Upcoming and live' : i === 4 ? 'Discovery order' : 'All'}
                      </option>
                      <Options items={items as Record<string, string>} />
                    </select>
                  </label>
                ))}
                <button
                  type="button"
                  className="text-link"
                  onClick={() => change({ mode: '', kind: '', seating: '', period: '', order: '' })}
                >
                  Reset filters
                </button>
              </>
            ) : (
              <>
                <Field
                  label="Event starts on"
                  name="date"
                  type="date"
                  defaultValue={date || localDate(new Date().toISOString()).slice(0, 10)}
                />
                <button type="button" className="text-link" onClick={() => change({ date: '' })}>
                  Any date
                </button>
              </>
            )}
            <button className="primary">Apply</button>
          </form>
        </Dialog>
      )}
    </>
  )
}
