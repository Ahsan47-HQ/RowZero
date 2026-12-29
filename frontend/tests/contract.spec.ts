import { test, expect } from '@playwright/test'
import { setup } from './fixture'

test('summary cards filter by event day and link to details without prefetching', async ({ page }) => {
  const { events, log } = await setup(page, false)
  Object.assign(events[0], {
    timezone: 'America/Los_Angeles',
    starts_at: '2027-01-10T07:30:00Z',
    ends_at: '2027-01-10T10:00:00Z',
    tags: ['PRF', 'CNC'],
  })
  await page.goto('/?date=2027-01-09')
  const card = page.locator('.event-card')
  await expect(card).toHaveCount(1)
  await expect(card.locator('time')).toHaveText('Jan09')
  await expect(card).toContainText('11:30 PM')
  await expect(card).toContainText('Concert · Performance')
  await expect(page.locator('.spot')).toContainText('11:30 PM')
  expect(log.filter((r) => /public\/events\/\d+/.test(r))).toEqual([])
  const more = page.getByRole('link', { name: /More info/ })
  await expect(more).toHaveAttribute('href', '/events/1')
  await more.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.details h1')).toHaveText(events[0].title)
  await expect(page.locator('.meta time')).toHaveText(
    /9 Jan 2027 · 11:30 PM .+\(Sun, 10 Jan 2027 · 1:00 PM .+ your time\)/,
  )
})

test('cold detail URL, full description, public directions and same-day viewer time', async ({
  page,
}) => {
  const { events, log } = await setup(page, false)
  Object.assign(events[0], {
    timezone: 'Europe/London',
    starts_at: '2027-01-09T10:00:00Z',
    directions_link: 'https://example.org/map',
    description: 'A full description only available on the detail route.',
  })
  await page.goto('/events/1')
  await expect(page.locator('.details h1')).toHaveText(events[0].title)
  expect(log).toContain('GET /api/public/events/1/')
  expect(log).not.toContain('GET /api/public/events/')
  await expect(page.locator('.meta time')).toHaveText(/9 Jan 2027 · 10:00 AM .+\(3:30 PM .+ your time\)/)
  await expect(page.locator('.about')).toContainText(events[0].description)
  await expect(page.locator('.meta')).toContainText(events[0].venue)
  await expect(page.getByRole('link', { name: /Get directions/ })).toHaveAttribute(
    'href',
    events[0].directions_link,
  )
  await expect(page.getByText('35 spots left')).toBeVisible()
  await expect(page.getByText('Sign in to book')).toBeVisible()
})
test('same time, missing or invalid zone and detail request failure', async ({ page }) => {
  const { events } = await setup(page, false)
  let failing = true
  await page.route('**/api/public/events/1/', (route) =>
    failing ? route.fulfill({ status: 500, body: 'internal exception' }) : route.fallback(),
  )
  await page.goto('/events/1')
  await expect(page.getByRole('alert')).toContainText('server')
  failing = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.meta time')).toContainText('9:00 PM')
  await expect(page.locator('.meta time')).not.toContainText('your time')
  for (const timezone of ['Invalid/City', undefined]) {
    events[0].timezone = timezone
    await page.reload()
    await expect(page.locator('.meta time')).toContainText('3:30 PM UTC')
    await expect(page.locator('.meta time')).toContainText('9:00 PM')
  }
})
test('sold out, unknown availability and ended events', async ({ page }) => {
  const { events } = await setup(page)
  for (const i of [0, 3]) {
    events[i].remaining_tickets = 0
    await page.goto('/events/' + events[i].id)
    await expect(page.getByText('Sold out')).toBeVisible()
    await expect(page.getByText('Continue to booking')).toHaveCount(0)
    events[i].remaining_tickets = null
    await page.reload()
    await expect(page.getByText('Continue to booking')).toBeVisible()
    await expect(page.locator('.booking')).not.toContainText('left')
  }
  delete events[0].remaining_tickets
  await page.goto('/events/1')
  await expect(page.getByText('Continue to booking')).toBeVisible()
  await expect(page.locator('.booking')).not.toContainText('spots left')
  events[0].ends_at = '2026-01-01T12:00:00Z'
  events[0].remaining_tickets = 0
  await page.reload()
  await expect(page.getByText(/Booking is closed/)).toBeVisible()
  await expect(page.getByText('Sold out')).toHaveCount(0)
})
test('availability conflict refreshes summary and seats and permits reselection', async ({ page }) => {
  const { events } = await setup(page)
  await page.goto('/events/4')
  await expect(page.getByText('2 seats left')).toBeVisible()
  await page.getByRole('button', { name: '2', exact: true }).click()
  events[3].remaining_tickets = 1
  await page.route('**/api/public/events/4/seats/', (route) =>
    route.fulfill({
      json: [2, 3].map((id) => ({
        id,
        section: 'North',
        row: 'B',
        label: String(id),
        available: id === 3,
      })),
    }),
  )
  await page.route('**/api/bookings/', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 409, json: { detail: 'Selection unavailable.' } })
      : route.fallback(),
  )
  const refreshedSeats = page.waitForResponse('**/api/public/events/4/seats/')
  await page.getByText('Continue to booking').click()
  await expect(page.getByText('Selection unavailable.')).toBeVisible()
  await expect(page.getByText('1 seat left')).toBeVisible()
  expect((await refreshedSeats).ok()).toBe(true)
  await expect(page.getByRole('button', { name: '2', exact: true })).toBeDisabled()
  await expect(page.getByText('Continue to booking')).toBeDisabled()
  await page.getByRole('button', { name: '3', exact: true }).click()
  await expect(page.getByText('Continue to booking')).toBeEnabled()
})
test('general admission uses remaining tickets and lets the customer reduce a rejected quantity', async ({
  page,
}) => {
  const { events } = await setup(page)
  events[0].remaining_tickets = 2
  await page.goto('/events/1')
  await page.getByRole('button', { name: 'Add ticket' }).click()
  await expect(page.getByRole('button', { name: 'Add ticket' })).toBeDisabled()
  events[0].remaining_tickets = 1
  await page.route('**/api/bookings/', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 409, json: { detail: 'There are no enough tickets left.' } })
      : route.fallback(),
  )
  await page.getByText('Continue to booking').click()
  await expect(page.getByRole('alert')).toContainText('not enough tickets')
  await expect(page.getByText('1 spot left')).toBeVisible()
  await expect(page.getByText('Continue to booking')).toBeDisabled()
  await page.getByRole('button', { name: 'Remove ticket' }).click()
  await expect(page.getByText('Continue to booking')).toBeEnabled()
})
test('cancelled titles come from bookings, with legacy fallback and event precedence', async ({
  page,
}) => {
  const { bookings, events } = await setup(page)
  events.length = 0
  Object.assign(bookings[0], { event_title: 'A cancelled concert', event_status: 'CXL', status: 'CAN' })
  bookings[1].status = 'CAN'
  delete bookings[1].event_title
  await page.goto('/tickets?tab=Cancelled')
  await expect(page.locator('.pass h2')).toHaveText(['A cancelled concert', 'Event #5'])
  await expect(page.locator('.pass .eyebrow')).toHaveText(['Event cancelled', 'Cancelled'])
  await page.goto('/tickets/1')
  await expect(page.locator('.digital h1')).toHaveText('Event cancelled')
  await expect(page.locator('.pass h2')).toHaveText('A cancelled concert')
})
test('organizer saves event-local times across DST and rejects a skipped hour', async ({ page }) => {
  await setup(page)
  await page.goto('/organizers/1/events/new')
  await page.getByLabel('Event time zone').fill('America/New_York')
  await page.getByLabel('Starts').fill('2027-03-14T02:30')
  await page.getByLabel('Ends').fill('2027-03-14T03:30')
  await page.getByText('Save draft').click()
  await expect(page.getByRole('alert')).toContainText('skipped')
  await page.getByLabel('Starts').fill('2027-03-14T01:30')
  const request = page.waitForRequest(
    (r) => r.url().endsWith('/api/organizers/1/events/') && r.method() === 'POST',
  )
  await page.route('**/api/organizers/1/events/', (route) =>
    route.fulfill({ status: 400, json: { title: ['Review title.'] } }),
  )
  await page.getByText('Save draft').click()
  expect((await request).postDataJSON()).toMatchObject({
    timezone: 'America/New_York',
    starts_at: '2027-03-14T06:30:00Z',
    ends_at: '2027-03-14T07:30:00Z',
  })
})
test('unrelated edits preserve the original instant, repeated hour and precision', async ({ page }) => {
  const { managed } = await setup(page)
  const schedule = {
    timezone: 'America/New_York',
    starts_at: '2027-11-07T06:30:00.123456Z',
    ends_at: '2027-11-07T08:00:00Z',
  }
  Object.assign(managed[3], schedule)
  await page.goto('/organizers/1/events/4')
  await expect(page.getByLabel('Starts')).toHaveValue(/^2027-11-07T01:30/)
  await page.getByLabel('Event name').fill('New title')
  const request = page.waitForRequest((r) => r.method() === 'PATCH')
  await page.getByText('Save draft').click()
  expect((await request).postDataJSON()).toMatchObject(schedule)
})
