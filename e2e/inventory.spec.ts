import type { Page } from '@playwright/test'
import { test, expect, addProduct, savedProduct, sellCash, setPin, setSettings, stat, tapPad } from './helpers'

const openProduct = async (page: Page, name: string) => {
  await page.goto('#/products')
  await page.getByRole('link', { name: new RegExp(name) }).click()
}
const stockOf = async (page: Page, name: string, text: string) => {
  await page.goto('#/products')
  await expect(page.getByRole('link', { name: new RegExp(name) })).toContainText(text)
}

test.beforeEach(async ({ page }) => { await setSettings(page, { mode: 'advanced' }) })

test('damaged stock is taken out with a reason, shows in the history, and has Undo', async ({ page }) => {
  await addProduct(page, { name: 'Eggs', price: '9', cost: '7', stock: '30' })
  await sellCash(page, 'Eggs', 2)
  await openProduct(page, 'Eggs')
  await page.getByRole('button', { name: /Take out stock/ }).click()
  await page.getByRole('button', { name: 'Damaged' }).click()
  await tapPad(page, '4')
  await page.getByRole('dialog').getByRole('button', { name: /Save/ }).click()
  await expect(page.getByText('Took out 4 piece')).toBeVisible()

  await page.getByRole('link', { name: /Stock history/ }).click()
  const rows = page.locator('main li')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText('Damaged')
  await expect(rows.nth(0)).toContainText('−4')
  await expect(rows.nth(0)).toContainText('24 left')
  await expect(rows.nth(1)).toContainText('28 left') // after the sale
  await expect(rows.nth(2)).toContainText('30 left') // starting stock

  // the loss is valued at cost
  await page.goto('#/inventory')
  await expect(stat(page, 'Stock value (cost)')).toContainText('₱168')
  await expect(page.getByRole('heading', { name: 'Taken out in 30 days' }).locator('../..')).toContainText('₱28')
  await page.getByRole('button', { name: /Undo/ }).click()
  await stockOf(page, 'Eggs', '28 piece')
})

test('a stock count keeps sales made while counting, and Undo opens it again', async ({ page }) => {
  await addProduct(page, { name: 'Candy', price: '1', cost: '1', stock: '50' })
  await addProduct(page, { name: 'Gum', price: '2', stock: '10' })
  await page.goto('#/inventory/count')
  await page.getByRole('button', { name: /Start counting/ }).click()
  await page.getByRole('button', { name: /Candy/ }).click()
  await tapPad(page, '45')
  await page.getByRole('dialog').getByRole('button', { name: /Save/ }).click()
  await expect(page.getByText('1 of 2 counted')).toBeVisible()

  // 3 are sold before the count is finished: 45 on the shelf becomes 42
  await sellCash(page, 'Candy', 3)
  await page.goto('#/inventory/count')
  await page.getByRole('button', { name: /Finish count/ }).click()
  await expect(page.getByRole('dialog')).toContainText('Record 50, counted 45')
  await expect(page.getByRole('dialog')).toContainText('1 product was not counted')
  await page.getByRole('button', { name: /Update my stock/ }).click()
  await expect(page.getByText('Stock updated from the count')).toBeVisible()
  await page.getByRole('button', { name: /Undo/ }).click()
  await expect(page.getByText('1 of 2 counted')).toBeVisible()
  await page.getByRole('button', { name: /Finish count/ }).click()
  await page.getByRole('button', { name: /Update my stock/ }).click()
  await expect(page.getByText('Past counts')).toBeVisible()
  await stockOf(page, 'Candy', '42 piece')
  await stockOf(page, 'Gum', '10 piece')
})

test('what to buy becomes a purchase order, received in two deliveries', async ({ page }) => {
  await page.goto('#/inventory/suppliers')
  await page.getByRole('button', { name: /Supplier/ }).click()
  await page.getByLabel('Supplier name').fill('Puregold')
  await page.getByRole('button', { name: /Save/ }).click()
  await expect(page.getByRole('button', { name: /Puregold/ })).toBeVisible()

  await addProduct(page, { name: 'Milk', price: '30', cost: '20', stock: '2' }) // warning level is 5
  await openProduct(page, 'Milk')
  await page.getByLabel('Supplier').selectOption('Puregold')
  await page.getByRole('button', { name: /Save/ }).click()
  await savedProduct(page, 'Milk')

  await page.goto('#/inventory')
  await page.getByRole('button', { name: /Make an order \(1 item\)/ }).click()
  await expect(page.getByRole('heading', { name: 'Purchase order 1' })).toBeVisible()
  await expect(page.getByLabel('Supplier')).toHaveValue(/.+/)
  await page.getByLabel('How many').fill('10')
  await page.getByRole('button', { name: /^Ordered/ }).click()
  await expect(page.getByText('0 of 10 arrived')).toBeVisible()

  // already on the way, so it is not suggested again
  await page.goto('#/inventory')
  await expect(page.getByText('You have enough of everything.')).toBeVisible()
  await expect(page.getByRole('link', { name: /Purchase orders 1 on the way/ })).toBeVisible()
  await page.getByRole('link', { name: /Purchase orders/ }).click()
  await page.getByRole('link', { name: /Puregold/ }).click()

  await page.getByRole('button', { name: /Receive/ }).click()
  await page.getByLabel('Arrived (piece)').fill('6')
  await page.getByLabel('Price per piece').fill('22')
  await page.getByRole('button', { name: /Add to my stock/ }).click()
  await expect(page.getByText('6 of 10 arrived')).toBeVisible()
  await page.getByRole('button', { name: /Undo/ }).click()
  await expect(page.getByText('0 of 10 arrived')).toBeVisible()

  for (const n of ['6', '4']) {
    await page.getByRole('button', { name: /Receive/ }).click()
    await page.getByLabel('Arrived (piece)').fill(n)
    await page.getByRole('button', { name: /Add to my stock/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await expect(page.getByText('10 of 10 arrived')).toBeVisible()
  await expect(page.getByRole('button', { name: /Receive/ })).toHaveCount(0)
  await stockOf(page, 'Milk', '12 piece')
})

test('average cost blends old and new stock; Undo puts the old cost back', async ({ page }) => {
  await setSettings(page, { costing: 'average' })
  await addProduct(page, { name: 'Soap', price: '30', cost: '20', stock: '10' })
  await openProduct(page, 'Soap')
  await page.getByRole('button', { name: /Add stock/ }).click()
  await tapPad(page, '30')
  await page.getByLabel(/Price you paid per/).fill('24')
  await page.getByRole('dialog').getByRole('button', { name: /Save/ }).click()
  await expect(page.getByLabel(/Your cost/)).toHaveValue('23') // (10 × 20 + 30 × 24) ÷ 40
  await page.getByRole('button', { name: /Undo/ }).click()
  await expect(page.getByLabel(/Your cost/)).toHaveValue('20')
  await expect(page.getByText('In stock now').locator('..')).toContainText('10 piece')
})

test('products are found by item code', async ({ page }) => {
  await addProduct(page, { name: 'Ballpen', price: '10', stock: '5' })
  await openProduct(page, 'Ballpen')
  await page.getByLabel(/Item code/).fill('PEN-7')
  await page.getByRole('button', { name: /Save/ }).click()
  await savedProduct(page, 'Ballpen')
  await page.goto('#/sell')
  await page.getByPlaceholder(/Search product/).fill('pen-7')
  await page.keyboard.press('Enter') // the only match goes in the cart
  await expect(page.getByRole('button', { name: '1 item' })).toBeVisible()
})

test('inventory pages ask for the owner PIN', async ({ page }) => {
  await setPin(page, '1234')
  for (const route of ['inventory', 'inventory/moves', 'inventory/count', 'inventory/orders', 'inventory/suppliers', 'sales']) {
    await page.goto(`#/${route}`)
    await expect(page.getByText('Enter the owner PIN'), route).toBeVisible()
  }
})

test('correcting a product during a full stock count is not applied twice', async ({ page }) => {
  await addProduct(page, { name: 'Candy', price: '1', stock: '12' })
  await page.goto('#/inventory/count')
  await page.getByRole('button', { name: /Start counting/ }).click()
  await page.getByRole('button', { name: /Candy/ }).click()
  await tapPad(page, '10')
  await page.getByRole('dialog').getByRole('button', { name: /Save/ }).click()
  await expect(page.getByText('1 of 1 counted')).toBeVisible()

  await openProduct(page, 'Candy')
  await page.getByRole('button', { name: /Count stock/ }).click()
  await tapPad(page, '10')
  await page.getByRole('dialog').getByRole('button', { name: /Save/ }).click()
  await expect(page.getByText('In stock now').locator('..')).toContainText('10 piece')

  await page.goto('#/inventory/count')
  await page.getByRole('button', { name: /Finish count/ }).click()
  await page.getByRole('button', { name: /Update my stock/ }).click()
  await expect(page.getByText('Past counts')).toBeVisible()
  await stockOf(page, 'Candy', '10 piece')
})

test('Undo of a finished count joins a new count that was already started', async ({ page }) => {
  for (const name of ['Candy', 'Gum']) await addProduct(page, { name, price: '1', stock: '10' })
  const count = async (name: string, n: string) => {
    await page.getByRole('button', { name: new RegExp(name) }).click()
    await tapPad(page, n)
    await page.getByRole('dialog').getByRole('button', { name: /Save/ }).click()
  }
  await page.goto('#/inventory/count')
  await page.getByRole('button', { name: /Start counting/ }).click()
  await count('Candy', '8')
  await page.getByRole('button', { name: /Finish count/ }).click()
  await page.getByRole('button', { name: /Update my stock/ }).click()
  await page.getByRole('button', { name: /Start counting/ }).click()
  await page.getByRole('button', { name: /Undo/ }).click()
  await expect(page.getByText('1 of 2 counted')).toBeVisible()
  await count('Gum', '9')
  await page.getByRole('button', { name: /Finish count/ }).click()
  await page.getByRole('button', { name: /Update my stock/ }).click()
  await stockOf(page, 'Candy', '8 piece')
  await stockOf(page, 'Gum', '9 piece')
})

test('a barcode scanned while a number pad is open is not taken as the amount', async ({ page }) => {
  await addProduct(page, { name: 'Candy', price: '1', stock: '10' })
  await openProduct(page, 'Candy')
  await page.getByRole('button', { name: /Count stock/ }).click()
  await page.keyboard.press('7')
  await page.waitForTimeout(80) // a person's typing is slower than a scanner's
  await page.keyboard.type('4800016052132')
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: /Save/ }).click()
  await expect(page.getByText('In stock now').locator('..')).toContainText('7 piece')
})

test('a bigger unit without a price is not saved', async ({ page }) => {
  await addProduct(page, { name: 'Candy', price: '1', stock: '10' })
  await openProduct(page, 'Candy')
  await page.getByRole('button', { name: /bigger unit|Add unit/i }).click()
  await page.locator('.unit-row input').first().fill('pack')
  await page.getByRole('button', { name: /Save/ }).click()
  await expect(page.getByText(/Fill in the name/).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Edit product' })).toBeVisible()
})
