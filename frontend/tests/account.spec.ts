import { test, expect } from '@playwright/test'
import { setup } from './fixture'
test('missing customer profile leads back to event after setup', async ({ page }) => {
  await setup(page)
  let created = false
  await page.route('**/api/auth/customer/', async (route) => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ country: 'India', dob: '1998-09-20' })
      created = true
      return route.fulfill({ status: 201, json: { country: 'India', dob: '1998-09-20', user: 1 } })
    }
    if (!created) return route.fulfill({ status: 404, json: { detail: 'Not found' } })
    return route.fallback()
  })
  await page.goto('/events/1')
  await page.getByText('Set up booking profile').click()
  await page.getByLabel('Date of birth').fill('1998-09-20')
  await page.getByLabel('Country').fill('India')
  await page.getByText('Save and return to event').click()
  await expect(page.getByText('Continue to booking')).toBeVisible()
})
test('accepted members have read-only views and cannot create events', async ({ page }) => {
  await setup(page)
  await page.route('**/api/auth/organizer-memberships/me/', (route) =>
    route.fulfill({ json: [{ id: 2, status: 'A', role: 'MEM', user: 1, organizer: 1 }] }),
  )
  await page.goto('/organizers/1')
  await expect(page.getByText('The Studio')).toBeVisible()
  await expect(page.getByText('Create event')).toHaveCount(0)
  await page.goto('/organizers/1/events/4')
  await expect(page.getByLabel('Event name')).toBeDisabled()
  await expect(page.getByText('Save draft')).toHaveCount(0)
  await page.goto('/organizers/1/events/new')
  await expect(page.getByText('Event unavailable')).toBeVisible()
})
test('cancelled event, expired pending hold and missing booking', async ({ page }) => {
  const { bookings } = await setup(page)
  bookings[0].event_status = 'CXL'
  bookings[1].status = 'PEN'
  bookings[1].expires_at = '2026-12-09T12:00:00Z'
  await page.goto('/tickets/1')
  await expect(page.getByRole('heading', { name: 'Event cancelled' })).toBeVisible()
  await expect(page.getByText('Print ticket')).toHaveCount(0)
  await page.goto('/tickets/2')
  await expect(page.getByRole('heading', { name: 'Expired' })).toBeVisible()
  await expect(page.getByText('Confirm booking')).toHaveCount(0)
  await page.goto('/tickets/99')
  await expect(page.getByText('Booking not found')).toBeVisible()
})
