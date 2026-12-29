import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { setup } from './fixture'
test('reference layouts, reflow and accessibility', async ({ page }) => {
  test.setTimeout(150000)
  const { events } = await setup(page)
  const issues: string[] = []
  page.on('pageerror', (err) => issues.push(err.message))
  const routes = [
    ['home', '/?city=Bengaluru', '.spot'],
    ['details', '/events/5', '.booking .quantity'],
    ['tickets', '/tickets', '.pass'],
    ['booking', '/tickets/2', '.receipt'],
    ['account', '/account', 'input[name=dob]'],
    ['organizers', '/organizers', '.list-row'],
    ['dashboard', '/organizers/1', '.list-row'],
    ['editor', '/organizers/1/events/4', '.seats'],
    ['create', '/organizers/1/events/new', '.editor'],
    ['missing', '/404', '.empty'],
    ['login', '/login', 'input[name=password]'],
    ['register', '/register', 'input[name=confirm]'],
  ]
  for (const [name, path, selector] of routes) {
    if (name === 'login') await page.evaluate(() => sessionStorage.clear())
    if (name === 'login') await page.evaluate(() => sessionStorage.setItem('initialized', '1'))
    await page.goto(path)
    await expect(page.locator(selector).first()).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    for (const width of [1536, 320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: width === 1536 ? 1024 : 860 })
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      )
      expect.soft(overflow, name + ' ' + width).toBe(false)
      if (width === 1536 || width === 390) {
        await page.evaluate(async () => {
          await Promise.all(
            Array.from(document.images, (img) => {
              img.loading = 'eager'
              return img.decode()
            }),
          )
        })
        const file = name + (width === 390 ? '-mobile' : '') + '.png'
        await page.screenshot({
          path: (['home', 'tickets', 'details'].includes(name) ? 'screenshots/' : '.qa/') + file,
          fullPage: true,
        })
      }
    }
    if (['home', 'details', 'tickets', 'login', 'editor'].includes(name)) {
      const audit = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze()
      for (const v of audit.violations)
        issues.push(name + ' ' + v.id + ' ' + v.nodes.map((n) => n.target).join(' '))
    }
  }
  events[4].title = 'Supercalifragilisticexpialidocious'.repeat(5)
  events[4].city = 'Very long city name '.repeat(10)
  events[4].venue = ''
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/')
  await expect(page.locator('.spot h2')).toContainText('Supercalifragilistic')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(issues).toEqual([])
})
