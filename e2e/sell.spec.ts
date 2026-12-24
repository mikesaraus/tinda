import { test, expect, addProduct, homeSummary, tapPad } from './helpers'

test('cash sale with bill buttons shows sukli and deducts stock', async ({ page }) => {
  await addProduct(page, { name: 'Softdrink', price: '25', stock: '10' })
  await page.goto('#/sell')
  const tile = page.getByRole('button', { name: /Softdrink/ }).first()
  await tile.click()
  await tile.click()
  await page.getByRole('button', { name: 'Pay ₱50' }).click()
  await page.getByRole('button', { name: '₱100', exact: true }).click()
  await expect(page.getByText('Change (Sukli)').locator('..')).toContainText('₱50')
  await page.getByRole('button', { name: /Done/ }).click()
  await expect(page.getByText('Sale saved: ₱50')).toBeVisible()

  await page.goto('#/products')
  await expect(page.getByRole('link', { name: /Softdrink/ })).toContainText('8 piece')
  await expect(await homeSummary(page)).toContainText('₱50')
})

test('Undo after a sale puts the stock back', async ({ page }) => {
  await addProduct(page, { name: 'Bread', price: '5', stock: '10' })
  await page.goto('#/sell')
  await page.getByRole('button', { name: /Bread/ }).first().click()
  await page.getByRole('button', { name: /^Pay/ }).click()
  await page.getByRole('button', { name: 'Exact' }).click()
  await page.getByRole('button', { name: /Done/ }).click()
  await page.getByRole('button', { name: /Undo/ }).click()

  await page.goto('#/products')
  await expect(page.getByRole('link', { name: /Bread/ })).toContainText('10 piece')
})

test('Other amount can be sold without a product', async ({ page }) => {
  await page.goto('#/sell')
  await page.getByRole('button', { name: /Other amount/ }).click()
  await page.getByPlaceholder(/What is it/).fill('Ice')
  await tapPad(page, '15')
  await page.getByRole('button', { name: /Add/ }).click()
  await page.getByRole('button', { name: 'Pay ₱15' }).click()
  await page.getByRole('button', { name: 'Exact' }).click()
  await page.getByRole('button', { name: /Done/ }).click()
  await expect(page.getByText('Sale saved: ₱15')).toBeVisible()
})

test('utang sale creates the customer and records the balance', async ({ page }) => {
  await addProduct(page, { name: 'Coffee', price: '12', stock: '20' })
  await page.goto('#/sell')
  await page.getByRole('button', { name: /Coffee/ }).first().click()
  await page.getByRole('button', { name: /^Pay/ }).click()
  await page.getByRole('button', { name: /Utang/ }).click()
  await page.getByPlaceholder(/Customer name/).fill('Mang Jose')
  await page.getByRole('button', { name: /New customer: Mang Jose/ }).click()
  await expect(page.getByText('₱12 added to Mang Jose’s utang')).toBeVisible()

  await page.goto('#/utang')
  await expect(page.getByRole('link', { name: /Mang Jose/ })).toContainText('₱12')
  await page.getByRole('link', { name: /Mang Jose/ }).click()
  await page.getByRole('button', { name: /Payment/ }).click()
  await page.getByRole('button', { name: /Pay all/ }).click()
  await page.getByRole('button', { name: /Save/ }).click()
  await expect(page.getByText('Payment saved: ₱12')).toBeVisible()
  await expect(page.getByText('Owes you').locator('..')).toContainText('₱0')
})

test('the Undo toast never blocks the next sale', async ({ page }) => {
  await addProduct(page, { name: 'Candy', price: '1', stock: '50' })
  await page.goto('#/sell')
  const tile = page.getByRole('button', { name: /Candy/ }).first()
  await tile.click()
  await page.getByRole('button', { name: /^Pay/ }).click()
  await page.getByRole('button', { name: 'Exact' }).click()
  await page.getByRole('button', { name: /Done/ }).click()
  await expect(page.getByRole('button', { name: /Undo/ })).toBeVisible()
  // Next customer, while the toast is still showing: no waiting allowed.
  await tile.click()
  await page.getByRole('button', { name: /^Pay/ }).click({ timeout: 1000 })
  await page.getByRole('button', { name: 'Exact' }).click({ timeout: 1000 })
  await expect(page.getByRole('button', { name: /Undo/ })).toBeVisible()
})

test('an open modal covers the Undo toast, so its buttons cannot hit Undo by mistake', async ({ page }) => {
  await addProduct(page, { name: 'Candy', price: '1', stock: '50' })
  await page.goto('#/sell')
  const tile = page.getByRole('button', { name: /Candy/ }).first()
  await tile.click()
  await page.getByRole('button', { name: /^Pay/ }).click()
  await page.getByRole('button', { name: 'Exact' }).click()
  await page.getByRole('button', { name: /Done/ }).click()
  await expect(page.getByRole('button', { name: /Undo/ })).toBeVisible()

  await tile.click()
  await page.getByRole('button', { name: /^Pay/ }).click()
  // Every button in the Pay window is tappable right away (none sits under the toast).
  for (const name of ['Exact', /Done/]) await page.getByRole('dialog').getByRole('button', { name }).click({ timeout: 1000 })
  await expect(page.getByText('Sale saved: ₱1')).toBeVisible()
  await page.goto('#/products')
  await expect(page.getByRole('link', { name: /Candy/ })).toContainText('48 piece') // both sales kept
})

test('tapping the quantity in the cart lets you type a bulk amount', async ({ page }) => {
  await addProduct(page, { name: 'Candy', price: '8', stock: '50' })
  await addProduct(page, { name: 'Gum', price: '2', stock: '50' })
  await page.goto('#/sell')
  await page.getByRole('button', { name: /Candy/ }).first().click()
  await page.getByRole('button', { name: /Gum/ }).first().click()
  await page.getByRole('button', { name: '2 items' }).click()

  await page.getByRole('button', { name: 'Type how many Candy' }).click()
  await tapPad(page, '20')
  await expect(page.getByRole('dialog', { name: 'How many?' })).toContainText('₱160')
  await page.getByRole('button', { name: /Done/ }).click()
  await expect(page.getByRole('button', { name: 'Type how many Candy' })).toHaveText('20')
  await expect(page.getByRole('dialog', { name: 'Items' })).toContainText('₱162')

  // 0 removes the line, like the − button
  await page.getByRole('button', { name: 'Type how many Gum' }).click()
  await tapPad(page, '0')
  await page.getByRole('button', { name: /Done/ }).click()
  await expect(page.getByRole('button', { name: 'Type how many Gum' })).toHaveCount(0)
  await page.getByRole('button', { name: /Close/ }).click()

  await page.getByRole('button', { name: 'Pay ₱160' }).click()
  await page.getByRole('button', { name: 'Exact' }).click()
  await page.getByRole('button', { name: /Done/ }).click()
  await expect(page.getByText('Sale saved: ₱160')).toBeVisible()
  await page.goto('#/products')
  await expect(page.getByRole('link', { name: /Candy/ })).toContainText('30 piece')
})
