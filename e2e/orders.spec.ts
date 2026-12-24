import type { Page } from '@playwright/test'
import { test, expect, addProduct, setSettings } from './helpers'

const chip = (page: Page, label: string) => page.getByRole('button', { name: new RegExp(`^${label} ₱`) })
const tile = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(name) }).first()

test('Expert mode keeps several open orders: rename, switch, pay one, Undo', async ({ page }) => {
  await addProduct(page, { name: 'Rice', price: '10', stock: '20' })
  await addProduct(page, { name: 'Adobo', price: '60', stock: '20' })
  await setSettings(page, { mode: 'expert' })
  await page.goto('#/sell')
  await expect(page.getByRole('button', { name: /New order/ })).toHaveAttribute('aria-pressed', 'true')

  // first order, named with a quick pick
  await tile(page, 'Adobo').click()
  await expect(chip(page, 'Order 1')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: /Rename/ }).click()
  await page.getByRole('button', { name: 'Table 2', exact: true }).click()
  await expect(chip(page, 'Table 2')).toBeVisible()

  // second order, named by typing
  await page.getByRole('button', { name: /New order/ }).click()
  await tile(page, 'Rice').click()
  await tile(page, 'Rice').click()
  await page.getByRole('button', { name: /Rename/ }).click()
  await page.getByLabel('Order name').fill('Juan')
  await page.getByRole('button', { name: /Save/ }).click()
  await expect(chip(page, 'Juan')).toContainText('₱20')
  await expect(page.getByRole('button', { name: 'Pay ₱20' })).toBeVisible()

  // switch back to the table, add rice there too
  await chip(page, 'Table 2').click()
  await tile(page, 'Rice').click()
  await expect(page.getByRole('button', { name: 'Pay ₱70' })).toBeVisible()

  // open orders survive closing the app
  await page.reload()
  await expect(chip(page, 'Table 2')).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(page, 'Juan')).toContainText('₱20')

  // pay the table: it closes, Juan's order stays open
  await page.getByRole('button', { name: 'Pay ₱70' }).click()
  await page.getByRole('button', { name: 'Exact' }).click()
  await page.getByRole('button', { name: /Done/ }).click()
  await expect(page.getByText('Sale saved: ₱70')).toBeVisible()
  await expect(chip(page, 'Table 2')).toHaveCount(0)
  await expect(chip(page, 'Juan')).toBeVisible()
  await expect(page.getByRole('button', { name: /New order/ })).toHaveAttribute('aria-pressed', 'true')

  // Undo reopens the table with its items
  await page.getByRole('button', { name: /Undo/ }).click()
  await expect(chip(page, 'Table 2')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Pay ₱70' })).toBeVisible()
  await page.goto('#/products')
  await expect(page.getByRole('link', { name: /Adobo/ })).toContainText('20 piece') // stock put back
})

test('closing an unpaid order has Undo', async ({ page }) => {
  await addProduct(page, { name: 'Halo-halo', price: '50', stock: '10' })
  await setSettings(page, { mode: 'expert' })
  await page.goto('#/sell')
  await tile(page, 'Halo-halo').click()
  await page.getByRole('button', { name: /^\d+ items?$/ }).click()
  await expect(page.getByRole('dialog', { name: 'Order 1' })).toBeVisible()
  await page.getByRole('button', { name: /Close order/ }).click()
  await expect(page.getByText('Order 1 closed')).toBeVisible()
  await expect(chip(page, 'Order 1')).toHaveCount(0)
  await page.getByRole('button', { name: /Undo/ }).click()
  await expect(chip(page, 'Order 1')).toContainText('₱50')
})

test('in Simple mode the cart survives closing the app, with no order buttons', async ({ page }) => {
  await addProduct(page, { name: 'Soap', price: '25', stock: '10' })
  await page.goto('#/sell')
  await tile(page, 'Soap').click()
  await expect(page.getByRole('button', { name: 'Pay ₱25' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Pay ₱25' })).toBeVisible()
  await expect(page.getByRole('button', { name: /New order|Rename/ })).toHaveCount(0)
})

test('the order buttons stay in view under the header while scrolling the products', async ({ page }) => {
  await setSettings(page, { mode: 'expert' })
  await page.goto('#/products')
  await page.getByRole('button', { name: /Add common products/ }).first().click()
  await expect(page.getByText(/Added \d+ products/)).toBeVisible()
  await page.goto('#/sell')
  await tile(page, '555 Sardines').click()
  await page.getByRole('button', { name: /New order/ }).click()
  await tile(page, '555 Meat Loaf').click()

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)) // bottom of a long list
  const header = await page.getByRole('banner').boundingBox()
  const row = await page.getByTestId('order-row').boundingBox()
  expect(Math.round(row!.y)).toBe(Math.round(header!.y + header!.height)) // right under the header
  await chip(page, 'Order 1').click() // switch without scrolling back up
  await expect(chip(page, 'Order 1')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Pay ₱20.50' })).toBeVisible()
})
