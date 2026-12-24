import { test, expect, addProduct, sellCash } from './helpers'

test('starter products: one tap adds them at 0 stock, with Undo', async ({ page }) => {
  await page.goto('#/products')
  const add = page.getByRole('button', { name: /Add common products/ })

  // Undo removes them all and brings the offer back.
  await add.click()
  await expect(page.getByText(/Added \d+ products/)).toBeVisible()
  await page.getByRole('button', { name: /Undo/ }).click()
  await expect(add).toBeVisible()
  await expect(page.locator('ul li')).toHaveCount(0)

  await add.click()
  const sardines = page.getByRole('link', { name: /Saba Sardines 155g/ })
  await expect(sardines).toContainText('₱21.50') // DTI SRP, shown with centavos
  await expect(sardines).toContainText('Not stocked yet')
  await expect(sardines.locator('img')).toHaveAttribute('src', /^data:image\/svg\+xml/)

  // Long names truncate instead of widening the page (which made the phone zoom out and rows cover the Undo button).
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  // Not stocked yet is not "running low": no Home warning, empty Running low filter.
  await page.goto('#/')
  await expect(page.getByText(/running low/)).toHaveCount(0)
  await page.goto('#/products?low=1')
  await expect(page.getByText(/Nothing is running low/)).toBeVisible()
})

test('starter products skip names you already have, and stocking one makes it normal', async ({ page }) => {
  await addProduct(page, { name: 'Saba Sardines 155g', price: '25', stock: '3' })

  await page.goto('#/settings')
  await page.getByRole('button', { name: /Add common products/ }).click()
  await expect(page.getByText(/Added \d+ products/)).toBeVisible()

  await page.goto('#/products')
  await page.getByPlaceholder(/Search product/).fill('Saba Sardines')
  await expect(page.locator('ul li')).toHaveCount(1)
  await expect(page.locator('ul li')).toContainText('₱25') // the owner's own price was kept

  // Selling a starter item stocks it as normal (here below 0, so it asks for a count).
  await sellCash(page, 'Lucky 7 Sardines')
  await page.goto('#/products')
  await page.getByPlaceholder(/Search product/).fill('Lucky 7')
  await expect(page.locator('ul li')).toContainText('Check count')

  // Adding again finds nothing new.
  await page.goto('#/settings')
  await page.getByRole('button', { name: /Add common products/ }).click()
  await expect(page.getByText('You already have all the common products')).toBeVisible()
})

test('starter products come with barcodes where known, also for ones you already have', async ({ page }) => {
  await addProduct(page, { name: 'Milo Sachet 24g', price: '16' }) // the owner's own, no barcode yet
  await page.goto('#/settings')
  await page.getByRole('button', { name: /Add common products/ }).click()
  await expect(page.getByText(/Added \d+ products/)).toBeVisible()
  await expect(page.getByText(/Barcodes from Open Food Facts/)).toBeVisible()

  await page.goto('#/sell')
  await expect(page.getByRole('button', { name: /Pancit Canton Original/ })).toBeVisible()
  for (const code of ['4807770271229', '4800361413480']) { // Pancit Canton Original, Milo
    await page.keyboard.type(code)
    await page.keyboard.press('Enter')
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: /^\d+ items?$/ }).click()
  const cart = page.getByRole('dialog', { name: 'Items' })
  await expect(cart).toContainText('Lucky Me! Pancit Canton Original 60g')
  await expect(cart).toContainText('Milo Sachet 24g')
  await expect(cart).toContainText('₱16') // the owner's price was kept
})
