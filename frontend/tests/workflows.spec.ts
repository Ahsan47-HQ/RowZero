import { test, expect, type Page } from '@playwright/test'
import { setup } from './fixture'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
test('mobile search, categories, filters, keyboard spotlight and details', async ({ page }) => {
  await setup(page, false)
  await page.setViewportSize({ width: 375, height: 780 })
  await page.goto('/')
  await button(page, 'Next event').press('ArrowRight')
  await expect(page.locator('.spot h2')).toHaveText('Cubbon Park Run')
  await button(page, 'Search events').click()
  await page.getByLabel('Event, city or tag').fill('Clay')
  await button(page, 'Search').click()
  await expect(page.locator('.event-card')).toHaveCount(1)
  await button(page, 'Clear all').click()
  await button(page, 'Sports & Activities').click()
  await expect(page.locator('.event-card h2')).toHaveText(['Cubbon Park Run'])
  await button(page, 'All events').click()
  await button(page, 'Filters').click()
  await page.getByLabel('Event type or tag').selectOption('RCE')
  await page.getByLabel('Seating').selectOption('ASG')
  await button(page, 'Apply').click()
  await expect(page).toHaveURL(/kind=RCE/)
  await expect(page).toHaveURL(/seating=ASG/)
  await expect(page.locator('.event-card h2')).toHaveText(['Cubbon Park Run'])
  await button(page, 'Any date').click()
  await page.getByLabel('Event starts on').fill('2027-01-09')
  await button(page, 'Apply').click()
  await expect(page.getByText('No events match those filters.')).toBeVisible()
  await button(page, 'Clear filters').click()
  await page.getByRole('link', { name: 'View event' }).click()
  await expect(page.getByRole('heading', { name: 'The Local Train', level: 1 })).toBeVisible()
  await page.getByRole('link', { name: 'Sign in to book' }).click()
  await expect(page).toHaveURL(/login\?next=/)
})
test('protected routes, registration, login, reload and logout', async ({ page }) => {
  const { log } = await setup(page, false)
  await page.goto('/tickets')
  await page.getByRole('link', { name: 'Create an account' }).click()
  await page.getByLabel('Full name').fill('Anika')
  await page.getByLabel('Email').fill('anika@example.test')
  await page.locator('input[name=password]').fill('test-pw-1')
  await page.locator('input[name=confirm]').fill('different')
  await button(page, 'Create account').click()
  await expect(page.getByRole('alert')).toHaveText('Passwords don’t match.')
  await page.locator('input[name=confirm]').fill('test-pw-1')
  await button(page, 'Create account').click()
  await expect(page.getByText(/Account created/)).toBeVisible()
  await page.getByLabel('Email').fill('anika@example.test')
  await page.locator('input[name=password]').fill('test-pw-1')
  await button(page, 'Sign in').click()
  await expect(page.locator('.pass')).toHaveCount(2)
  await page.reload()
  await expect(page.locator('.pass')).toHaveCount(2)
  expect(log.filter((r) => r.includes('refresh'))).toHaveLength(1)
  await button(page, 'Account').click()
  await button(page, 'Sign out').click()
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('rowzero.refresh'))).toBeNull()
  expect(log).toContain('POST /api/auth/login/')
  expect(log).toContain('POST /api/auth/token/refresh/')
  expect(log).toContain('POST /api/auth/logout/')
})
test('quantity hold, double submission guard, confirmation, cancellation', async ({ page }) => {
  const { log } = await setup(page)
  await page.goto('/events/1')
  await button(page, 'Add ticket').click()
  await page.route('**/api/bookings/', async (route) => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ event_id: 1, tickets: 2 })
      await new Promise((resolve) => setTimeout(resolve, 180))
    }
    await route.fallback()
  })
  await button(page, 'Continue to booking').dblclick()
  await expect(page.getByRole('heading', { name: 'Review booking' })).toBeVisible()
  expect(log.filter((x) => x === 'POST /api/bookings/')).toHaveLength(1)
  await button(page, 'Confirm booking').click()
  await expect(page.getByText('Your booking is confirmed.')).toBeVisible()
  await button(page, 'Cancel booking').click()
  await button(page, 'Yes, cancel booking').click()
  await expect(page.getByRole('heading', { name: 'Cancelled' })).toBeVisible()
  await page.getByRole('link', { name: 'My tickets' }).last().click()
  await button(page, 'Cancelled (1)').click()
  await expect(page.locator('.pass h2')).toHaveText(['Midnight Frequencies'])
})
test('seat conflict, availability and assigned hold', async ({ page }) => {
  await setup(page)
  await page.goto('/events/4')
  await expect(button(page, '1')).toBeDisabled()
  await button(page, '2').click()
  let attempts = 0
  await page.route('**/api/bookings/', async (route) => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ event_id: 4, seat_ids: [2] })
      if (!attempts++)
        return route.fulfill({
          status: 409,
          json: { detail: 'One or more selected seats are unavailable.' },
        })
    }
    return route.fallback()
  })
  await button(page, 'Continue to booking').click()
  await expect(page.getByRole('alert')).toContainText('unavailable')
  await button(page, 'Continue to booking').click()
  await expect(page.getByText(/North \/ B \/ 2/)).toBeVisible()
})
test('unverified submission is reconciled without retry', async ({ page }) => {
  const { log } = await setup(page)
  let attempts = 0
  await page.route('**/api/bookings/', async (route) => {
    if (route.request().method() === 'POST') {
      attempts++
      return route.abort()
    }
    return route.fallback()
  })
  await page.goto('/events/3')
  await button(page, 'Continue to booking').click()
  await expect(page.getByText(/couldn’t verify/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Check my tickets' })).toBeVisible()
  await expect.poll(() => log.filter((x) => x === 'GET /api/bookings/').length).toBeGreaterThan(1)
  expect(attempts).toBe(1)
})
test('simultaneous access token rejections reuse one refresh, invalid refresh clears session', async ({
  page,
}) => {
  await setup(page)
  let refreshes = 0
  await page.route('**/api/auth/token/refresh/', (route) =>
    route.fulfill({ json: { access: 'jwt-' + ++refreshes } }),
  )
  await page.route(/\/api\/(auth\/(user\/details|customer)|bookings)\/$/, (route) =>
    route.request().headers().authorization === 'Bearer jwt-1'
      ? route.fulfill({ status: 401, json: { detail: 'Expired' } })
      : route.fallback(),
  )
  await page.goto('/events/1')
  await expect(button(page, 'Add ticket')).toBeVisible()
  expect(refreshes).toBe(2)
  await page.route('**/api/auth/token/refresh/', (route) =>
    route.fulfill({ status: 401, json: { detail: 'Expired' } }),
  )
  await page.goto('/tickets')
  await expect(button(page, 'Sign in')).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('rowzero.refresh'))).toBeNull()
})
test('server errors, empty collection, missing and closed events', async ({ page }) => {
  const { events } = await setup(page)
  let down = true
  await page.route('**/api/public/events/', (route) =>
    down ? route.fulfill({ status: 500, body: 'secret traceback' }) : route.fallback(),
  )
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('server')
  await expect(page.getByText(/traceback/)).toHaveCount(0)
  down = false
  events[0].ends_at = '2026-01-01T12:00:00Z'
  await page.goto('/events/1')
  await expect(page.getByText(/Booking is closed/)).toBeVisible()
  await page.goto('/events/404')
  await expect(page.getByText('Event unavailable')).toBeVisible()
  events.length = 0
  await page.goto('/')
  await expect(page.getByText('No upcoming events yet.')).toBeVisible()
})
test('owner draft omits assigned capacity, handles validation and edits seat layout', async ({
  page,
}) => {
  const { events } = await setup(page)
  await page.goto('/organizers/1/events/new')
  await page.getByLabel('Event name').fill('Demo')
  await page.getByLabel('Format').selectOption('HYB')
  await page.getByLabel('Seating').selectOption('ASG')
  await page.route('**/api/organizers/1/events/', async (route) => {
    const data = route.request().postDataJSON()
    expect(data).not.toHaveProperty('capacity')
    expect(data.seating_mode).toEqual('ASG')
    return route.fulfill({
      status: 400,
      json: { non_field_errors: ['Please review.'], tags: { 0: ['Invalid tag.'] } },
    })
  })
  await button(page, 'Save draft').click()
  await expect(page.getByRole('alert')).toContainText('Invalid tag')
  events[3].status = 'DFT'
  await page.goto('/organizers/1/events/4')
  await button(page, 'Resize').click()
  await page.getByLabel('Seats in row').fill('12')
  await page.route('**/api/organizers/1/events/4/seats/', (route) => {
    if (route.request().method() === 'PATCH') {
      expect(route.request().postDataJSON()).toEqual({ section: 'North', row: 'B', seat_count: 12 })
      return route.fulfill({ json: [] })
    }
    return route.fallback()
  })
  await button(page, 'Update row').click()
  await expect(page.getByText('Seat layout updated.')).toBeVisible()
})
