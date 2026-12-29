import { useEffect, useState } from 'react'
import { categories, kinds, modes, type EventSummary } from '../api/types'

const viewerZone = Intl.DateTimeFormat().resolvedOptions().timeZone
const zones = new Map<string, string>()
export function eventZone(zone?: string | null) {
  if (!zone || /^[+-]/.test(zone)) return 'UTC'
  if (!zones.has(zone)) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone })
      zones.set(zone, zone)
    } catch {
      return 'UTC'
    }
  }
  return zones.get(zone)!
}

const formatters = new Map<string, Intl.DateTimeFormat>()
function formatter(zone: string, style: Intl.DateTimeFormatOptions) {
  const key = zone + JSON.stringify(style)
  let found = formatters.get(key)
  if (!found) {
    found = new Intl.DateTimeFormat('en-IN', { ...style, timeZone: zone })
    formatters.set(key, found)
  }
  return found
}

export function dateText(value: string, full = true, zone = viewerZone) {
  return formatter(zone, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: full ? 'numeric' : undefined,
  })
    .format(new Date(value))
    .replace(/, (\d{4})$/, ' $1')
}
export function clock(value: string, zone?: string) {
  const date = new Date(value)
  const time = formatter(zone || viewerZone, { hour: 'numeric', minute: '2-digit', hour12: true })
    .format(date)
    .toUpperCase()
  if (!zone) return time
  const label =
    zone === 'UTC'
      ? 'UTC'
      : formatter(zone, { timeZoneName: 'short' })
          .formatToParts(date)
          .find((p) => p.type === 'timeZoneName')?.value
  return time + ' ' + (label || zone)
}
export function localDate(value: string, zone = viewerZone) {
  const parts = formatter(zone, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(value))
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return (
    fields.year +
    '-' +
    fields.month +
    '-' +
    fields.day +
    'T' +
    fields.hour +
    ':' +
    fields.minute +
    ':' +
    fields.second
  )
}
export function eventTime(
  value: string,
  timezone: EventSummary['timezone'],
  compact = false,
  includeViewer = false,
) {
  const zone = eventZone(timezone)
  const time = dateText(value, !compact, zone) + ' · ' + clock(value, zone)
  if (!includeViewer) return time
  const local = localDate(value)
  const scheduled = localDate(value, zone)
  if (local === scheduled) return time
  const day = scheduled.slice(0, 10) === local.slice(0, 10) ? '' : dateText(value) + ' · '
  return time + ' (' + day + clock(value, viewerZone) + ' your time)'
}

export function useNow() {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}
export const venue = (e: EventSummary & { venue?: string }) =>
  [e.venue, e.city].filter(Boolean).join(', ') || modes[e.event_mode]
export const upcoming = (e: EventSummary, now = Date.now()) => !!e.ends_at && Date.parse(e.ends_at) > now

export function filtered(events: EventSummary[], params: URLSearchParams) {
  const read = (key: string) => params.get(key) || ''
  const q = read('q').trim().toLowerCase()
  const results = events.filter((e) => {
    const tags = e.tags || []
    const search = [
      e.title,
      e.city,
      categories[e.supercategory],
      kinds[e.subcategory],
      modes[e.event_mode],
      ...tags.map((t) => kinds[t] || t),
    ]
      .join(' ')
      .toLowerCase()
    return (
      (!q || search.includes(q)) &&
      (!read('city') || read('city') === e.city) &&
      (!read('category') || read('category') === e.supercategory) &&
      (!read('kind') || [e.subcategory, ...tags].includes(read('kind'))) &&
      (!read('date') ||
        (e.starts_at && localDate(e.starts_at, eventZone(e.timezone)).slice(0, 10) === read('date'))) &&
      (!read('mode') || e.event_mode === read('mode')) &&
      (!read('seating') || e.seating_mode === read('seating')) &&
      (read('period') === 'past' ? !upcoming(e) : upcoming(e))
    )
  })
  const order = read('order')
  const start = (e: EventSummary) => (e.starts_at ? Date.parse(e.starts_at) : Infinity)
  return results.sort((a, b) =>
    order === 'name'
      ? a.title.localeCompare(b.title)
      : (start(a) - start(b) || a.id - b.id) * (order === 'latest' ? -1 : 1),
  )
}
