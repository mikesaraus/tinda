import { test as base, expect, type Page } from '@playwright/test'

/** Every test fails if the app logs a console error. Each test gets a fresh, empty database. */
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [async ({ page }, use) => {
    const errors: string[] = []
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    page.on('pageerror', (e) => errors.push(e.message))
    await use(errors)
    expect(errors, 'console errors').toEqual([])
  }, { auto: true }],
})
export { expect }

/** Tap digits on the app's on-screen number pad. */
export async function tapPad(page: Page, digits: string) {
  for (const d of digits) await page.getByRole('button', { name: d === '⌫' ? 'Delete last digit' : d, exact: true }).click()
}

export async function addProduct(page: Page, p: { name: string; price: string; cost?: string; stock?: string; expiry?: string }) {
  await page.goto('#/products') // come from the list like a user, so Save's "go back" lands there
  await page.getByRole('link', { name: /Add product/ }).click()
  await page.getByLabel('Product name').fill(p.name)
  await page.getByLabel(/Selling price/).fill(p.price)
  if (p.cost) await page.getByLabel(/Your cost/).fill(p.cost)
  if (p.stock) await page.getByLabel(/How many do you have now/).fill(p.stock)
  if (p.expiry) await page.getByLabel(/Expiry date \(soonest/).fill(p.expiry) // Advanced mode only
  await page.getByRole('button', { name: /Save/ }).click()
  await savedProduct(page, p.name)
}

/** Wait until a saved product form has gone back to the list, so the next page change isn't undone by it. */
export async function savedProduct(page: Page, name: string) {
  await expect(page.getByText(`Saved ${name}`)).toBeVisible()
  await expect(page).toHaveURL(/#\/products$/)
}

/** Tap a product once per item in `times`, then pay exact cash. */
export async function sellCash(page: Page, name: string, times = 1) {
  await page.goto('#/sell')
  const tile = page.getByRole('button', { name: new RegExp(name) }).first()
  for (let i = 0; i < times; i++) await tile.click()
  await page.getByRole('button', { name: /^Pay ₱/ }).click()
  await page.getByRole('button', { name: 'Exact' }).click()
  await page.getByRole('button', { name: /Done/ }).click()
  await expect(page.getByText(/Sale saved/)).toBeVisible()
}

/** Change app settings directly (e.g. { mode: 'advanced' } or { pin: '1234' }), then reload. */
export async function setSettings(page: Page, patch: Record<string, unknown>) {
  if (page.url() === 'about:blank') await page.goto('./')
  await page.evaluate((p) => {
    const s = JSON.parse(localStorage.getItem('settings') || '{}')
    localStorage.setItem('settings', JSON.stringify({ ...s, ...p }))
  }, patch)
  await page.reload()
}

export const setPin = (page: Page, pin: string) => setSettings(page, { pin })

/** A local 'YYYY-MM-DD' date `days` from today (negative = in the past). */
export function dayFromToday(days: number) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The Home summary card (sales, profit, unpaid utang). */
export const homeSummary = async (page: Page) => {
  await page.goto('#/')
  return page.locator('section').first()
}

/** Pay the current cart with exact cash. */
export async function payExact(page: Page) {
  await page.getByRole('button', { name: /^Pay ₱/ }).click()
  await page.getByRole('button', { name: 'Exact' }).click()
  await page.getByRole('button', { name: /Done/ }).click()
  await expect(page.getByText(/Sale saved/)).toBeVisible()
}

/** A summary number in the report or inventory, by its label. */
export const stat = (page: Page, label: string) => page.getByText(label, { exact: true }).first().locator('..')
