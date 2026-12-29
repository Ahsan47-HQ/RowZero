import { useState } from 'react'
import { Calendar, MapPin } from 'lucide-react'
import { categories, kinds, type EventSummary } from '../api/types'
import { eventTime, venue } from './format'
import { Zero } from '../components/ui'
function art(event: EventSummary) {
  const title = event.title.toLowerCase()
  if (/\b(dj|frequencies|electronic|techno)\b/.test(title)) return 'dj'
  if (/pottery|ceramic|clay/.test(title)) return 'studio'
  if (/comedy|stand.up/.test(title)) return 'stage'
  if (['RCE', 'MRT'].includes(event.subcategory)) return 'run'
  if (event.subcategory === 'CNC') return 'concert'
}
export function Photo({ event, priority = false }: { event?: EventSummary; priority?: boolean }) {
  const name = event && art(event)
  const [broken, set] = useState(false)
  return (
    <div className={'photo ' + (event?.supercategory || '')}>
      {name && !broken ? (
        <img
          alt=""
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          onError={() => set(true)}
          src={'/images/' + name + '.png'}
        />
      ) : (
        <div className="poster">
          <Zero large />
          <span>
            {(event && (kinds[event.subcategory] || categories[event.supercategory])) || 'RowZero'}
          </span>
        </div>
      )}
    </div>
  )
}
export function Metadata({
  event,
  compact = false,
  includeViewer = false,
}: {
  event: EventSummary
  compact?: boolean
  includeViewer?: boolean
}) {
  const start = event.starts_at
  return (
    <div className="meta">
      <div>
        <Calendar />
        {start ? (
          <time dateTime={start}>{eventTime(start, event.timezone, compact, includeViewer)}</time>
        ) : (
          'Date to be announced'
        )}
      </div>
      <div>
        <MapPin />
        {venue(event)}
      </div>
    </div>
  )
}
