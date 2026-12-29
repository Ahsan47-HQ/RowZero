import type { Page } from '@playwright/test'
import { catalogue, summary } from '../fixtures/catalogue'
import type { Booking } from '../src/api/types'
export async function setup(page: Page, signed = true) {
  const events = catalogue(2027)
  const managed = events.map((e) => ({ ...e, meeting_link: '' }))
  const bookings: Booking[] = [3, 5].map((event, i) => ({
    id: i + 1,
    event,
    event_title: events.find((e) => e.id === event)?.title,
    event_status: 'PUB',
    tickets: 1,
    seats: [],
    status: 'CNF',
    created_at: '2026-12-01T10:00:00Z',
    expires_at: null,
  }))
  const log: string[] = []
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00Z'))
  if (signed)
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('initialized')) {
        sessionStorage.setItem('rowzero.refresh', 'fixture')
        sessionStorage.setItem('initialized', '1')
      }
    })
  await page.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname
    if (!path.startsWith('/api/')) return route.continue()
    const method = req.method(),
      body = req.postDataJSON()
    log.push(method + ' ' + path)
    const reply = (json: unknown, status = 200) => route.fulfill({ status, json })
    if (path === '/api/public/events/') return reply(events.map(summary))
    const detail = /^\/api\/public\/events\/(\d+)\/$/.exec(path)
    if (detail) {
      const event = events.find((e) => e.id === Number(detail[1]) && e.status === 'PUB')
      return event ? reply(event) : reply({ detail: 'Not found.' }, 404)
    }
    if (path === '/api/auth/token/refresh/') return reply({ access: 'restored' })
    if (path === '/api/auth/login/') return reply({ access: 'first', refresh: 'fixture' })
    if (path === '/api/auth/register/')
      return reply({ name: body.name, email: body.email, phone_num: '' }, 201)
    if (path === '/api/auth/logout/') return reply({ detail: 'Successfully logged out' })
    if (!req.headers().authorization) return reply({ detail: 'Sign in' }, 401)
    if (path === '/api/auth/user/details/')
      return reply({ name: 'Anika', email: 'anika@example.test', phone_num: '' })
    if (path === '/api/auth/customer/') return reply({ dob: '2000-01-01', country: 'India', user: 1 })
    if (path === '/api/public/events/4/seats/')
      return reply(
        [1, 2, 3].map((id) => ({
          id,
          label: String(id),
          section: 'North',
          row: 'B',
          available: id !== 1,
        })),
      )
    if (path === '/api/bookings/' && method === 'GET') return reply(bookings)
    if (path === '/api/bookings/' && method === 'POST') {
      const booking: Booking = {
        id: 3,
        event: body.event_id,
        event_title: events.find((e) => e.id === body.event_id)?.title,
        event_status: 'PUB',
        seats: body.seat_ids || [],
        tickets: body.tickets || body.seat_ids.length,
        status: 'PEN',
        created_at: '2026-12-10T12:00:00Z',
        expires_at: '2026-12-10T12:10:00Z',
      }
      bookings.unshift(booking)
      return reply(booking, 201)
    }
    if (path === '/api/bookings/3/confirm/' || path === '/api/bookings/3/cancel/') {
      const b = bookings[0]
      b.status = path.includes('confirm') ? 'CNF' : 'CAN'
      b.expires_at = null
      return reply(b)
    }
    if (path === '/api/auth/organizer-memberships/me/')
      return reply([{ id: 3, role: 'OWN', status: 'A', organizer: 1, user: 1 }])
    if (path === '/api/auth/organizers/1/')
      return reply({ id: 1, name: 'The Studio', approval_status: 'APR', type: 'ORG' })
    if (path === '/api/organizers/1/events/') return reply(managed)
    if (path === '/api/organizers/1/events/4/') return reply({ ...managed[3], status: 'DFT' })
    if (path === '/api/organizers/1/events/4/seats/')
      return reply([{ section: 'North', row: 'B', id: 1, label: '1' }])
    return reply({ detail: 'Missing test response' }, 404)
  })
  return { log, events, bookings, managed }
}
