import type { Page } from '@playwright/test'
import { test, expect, addProduct, setSettings } from './helpers'

/** A USB scanner types the digits very fast, then presses Enter. */
async function scan(page: Page, code: string) {
  await page.keyboard.type(code)
  await page.keyboard.press('Enter')
}
const cartCount = (page: Page) => page.getByRole('button', { name: /^\d+ items?$/ })

test('an unknown barcode asks which product it is once, then adds it right away', async ({ page }) => {
  await addProduct(page, { name: 'Coke Mismo', price: '22' })
  await addProduct(page, { name: 'Sprite Mismo', price: '22' })
  await page.goto('#/sell')

  await scan(page, '4801981118502')
  const dialog = page.getByRole('dialog', { name: 'New barcode' })
  await expect(dialog).toContainText('4801981118502')
  await dialog.getByRole('button', { name: /Coke Mismo/ }).click()
  await expect(page.getByText('Barcode saved for Coke Mismo')).toBeVisible()
  await expect(cartCount(page)).toHaveText('1 item')

  await scan(page, '4801981118502')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(cartCount(page)).toHaveText('2 items')

  // Scanning into the search box works too, and clears it.
  const search = page.getByPlaceholder(/Search product/)
  await search.click()
  await scan(page, '4801981118502')
  await expect(cartCount(page)).toHaveText('3 items')
  await expect(search).toHaveValue('')
})

test('a 12-digit UPC matches the same 13-digit code', async ({ page }) => {
  await addProduct(page, { name: 'Imported Chips', price: '60' })
  await page.goto('#/sell')
  await scan(page, '012345678905') // UPC-A
  await page.getByRole('dialog', { name: 'New barcode' }).getByRole('button', { name: /Imported Chips/ }).click()
  await expect(page.getByText('Barcode saved for Imported Chips')).toBeVisible()
  await scan(page, '0012345678905') // same code read as EAN-13
  await expect(cartCount(page)).toHaveText('2 items')
})

test('not in the list: a new product starts with the scanned barcode', async ({ page }) => {
  await page.goto('#/sell')
  await expect(page.getByText('No products yet')).toBeVisible() // loaded
  await scan(page, '4800016052132')
  await page.getByRole('button', { name: /Not in my list/ }).click()
  await expect(page.getByText('4800016052132')).toBeVisible() // the barcode chip on the new product form
  await page.getByLabel('Product name').fill('C2 Apple 455mL')
  await page.getByLabel(/Selling price/).fill('30')
  await page.getByRole('button', { name: /Save/ }).click()
  await expect(page.getByText('Saved C2 Apple 455mL')).toBeVisible()
  await page.waitForURL(/#\/sell$/) // Save goes back to Sell

  await page.goto('#/sell')
  await expect(page.getByRole('button', { name: /C2 Apple/ })).toBeVisible()
  await scan(page, '4800016052132')
  await expect(cartCount(page)).toHaveText('1 item')
})

test('a pack has its own barcode; a barcode moves when given to another product', async ({ page }) => {
  await setSettings(page, { mode: 'advanced' })
  await addProduct(page, { name: 'Candy', price: '1' })
  await page.getByRole('link', { name: /Candy/ }).click()
  await page.getByRole('button', { name: /Add bigger unit/ }).click()
  const row = page.locator('.unit-row')
  await row.getByPlaceholder('pack').fill('pack')
  await row.getByLabel(/# of piece/).fill('50')
  await row.getByLabel('Price').fill('45')
  await page.getByLabel('Barcode of 1 pack').fill('4800000000017')
  await page.getByRole('button', { name: 'Add', exact: true }).last().click()
  await page.getByLabel('Barcode of 1 piece').fill('4800000000024')
  await page.getByRole('button', { name: 'Add', exact: true }).first().click()
  await page.getByRole('button', { name: /Save/ }).click()
  await expect(page.getByText('Saved Candy')).toBeVisible()
  await page.waitForURL(/#\/products$/) // Save goes back to the list

  await page.goto('#/sell')
  await expect(page.getByRole('button', { name: /Candy/ })).toBeVisible() // products loaded
  await scan(page, '4800000000017')
  await scan(page, '4800000000024')
  await cartCount(page).click()
  const cart = page.getByRole('dialog', { name: 'Items' })
  await expect(cart).toContainText('₱45 / pack')
  await expect(cart).toContainText('₱1 / piece')
  await page.keyboard.press('Escape')

  // Give the piece barcode to another product: it is taken off Candy.
  await addProduct(page, { name: 'Gum', price: '2' })
  await page.getByRole('link', { name: /Gum/ }).click()
  await page.getByLabel('Barcode').fill('4800000000024')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('button', { name: /Save/ }).click()
  await page.getByRole('link', { name: /Candy/ }).click()
  await expect(page.getByText('4800000000024')).toHaveCount(0)
  await expect(page.getByText('4800000000017')).toBeVisible()
})

test('the camera scanner has a box to type the number', async ({ page }) => {
  await setSettings(page, { mode: 'advanced' })
  await addProduct(page, { name: 'Coke Mismo', price: '22' })
  await page.goto('#/sell')
  await page.getByRole('button', { name: 'Scan', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Scan barcode' })
  await dialog.getByLabel(/type the number/).fill('4801981118502')
  await dialog.getByRole('button', { name: /Use this number/ }).click()
  await page.getByRole('dialog', { name: 'New barcode' }).getByRole('button', { name: /Coke Mismo/ }).click()
  await expect(cartCount(page)).toHaveText('1 item')
})

test('a scan whose digits arrive unevenly (busy phone) is still one whole barcode', async ({ page }) => {
  await page.goto('#/sell')
  await expect(page.getByText('No products yet')).toBeVisible()
  await page.keyboard.type('48')
  await page.waitForTimeout(150)
  await page.keyboard.type('00016052132')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('4800016052132')
})
