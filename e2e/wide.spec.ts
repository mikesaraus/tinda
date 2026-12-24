import { test, expect, addProduct, setSettings } from './helpers'

// Tablets (landscape) and computers: 1024px and wider.
test.use({ viewport: { width: 1280, height: 800 } })

test('on a wide screen the cart stays open beside the products', async ({ page }) => {
  await addProduct(page, { name: 'Candy', price: '8', stock: '50' })
  await page.goto('#/sell')
  const cart = page.getByRole('complementary', { name: 'Items' })
  await expect(cart).toContainText('No items yet')

  await page.getByRole('button', { name: /Candy/ }).first().click()
  await expect(cart).toContainText('Candy')
  await expect(page.getByRole('button', { name: /^\d+ items?$/ })).toBeHidden() // the phone cart bar is not used

  await cart.getByRole('button', { name: 'Type how many Candy' }).click()
  await page.getByRole('button', { name: '1', exact: true }).click()
  await page.getByRole('button', { name: '2', exact: true }).click()
  await page.getByRole('button', { name: /Done/ }).click()
  await expect(cart).toContainText('₱96')

  await cart.getByRole('button', { name: 'Pay ₱96' }).click()
  await page.getByRole('button', { name: 'Exact' }).click()
  await page.getByRole('button', { name: /Done/ }).click()
  await expect(page.getByText('Sale saved: ₱96')).toBeVisible()
  await expect(cart).toContainText('No items yet')
})

test('no page scrolls sideways on a wide screen', async ({ page }) => {
  await addProduct(page, { name: 'A product with a very long name that keeps going and going', price: '10', stock: '5' })
  await setSettings(page, { mode: 'expert' })
  for (const route of ['', 'sell', 'products', 'utang', 'report', 'settings', 'sales', 'inventory', 'inventory/moves', 'inventory/count', 'inventory/orders', 'inventory/suppliers']) {
    await page.goto(`#/${route}`)
    await expect(page.locator('h1').first()).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `#/${route}`).toBeLessThanOrEqual(0)
  }
})

test('a long cart never squeezes the cart heading', async ({ page }) => {
  await setSettings(page, { mode: 'expert' })
  await page.goto('#/products')
  await page.getByRole('button', { name: /Add common products/ }).first().click()
  await expect(page.getByText(/Added \d+ products/)).toBeVisible()
  await page.goto('#/sell')
  const tiles = page.locator('main .grid > button')
  for (let i = 1; i <= 8; i++) await tiles.nth(i).click() // enough lines to fill the panel
  await expect(page.getByRole('complementary').getByRole('heading')).toContainText('Order 1')
  const heading = page.getByRole('complementary').getByRole('heading')
  const { client, scroll } = await heading.evaluate((h) => ({ client: h.clientHeight, scroll: h.scrollHeight }))
  expect(client).toBeGreaterThanOrEqual(scroll) // the whole label shows, not cut in half
})

test('F9 opens the payment window and finishes a cash sale; Escape closes a popup', async ({ page }) => {
  await addProduct(page, { name: 'Candy', price: '8', stock: '50' })
  await page.goto('#/sell')
  await page.getByRole('button', { name: /Candy/ }).first().click()
  await expect(page.getByRole('complementary')).toContainText('₱8')
  await page.keyboard.press('F9')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('F9')
  await page.getByRole('dialog').getByRole('button', { name: 'Type' }).click()
  await page.keyboard.type('20')
  await expect(page.getByRole('dialog')).toContainText('₱12') // change
  await page.keyboard.press('F9')
  await expect(page.getByText('Sale saved: ₱8')).toBeVisible()
})
