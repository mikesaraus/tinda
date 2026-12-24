import { test, expect, addProduct, homeSummary, setPin, tapPad } from './helpers'

async function customerWithUtang(page: import('@playwright/test').Page, name: string, amount: string) {
  await page.goto('#/utang')
  await page.getByRole('button', { name: /Customer/ }).click()
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByRole('button', { name: /Save/ }).click()
  await page.getByRole('link', { name: new RegExp(name) }).click()
  await page.getByRole('button', { name: /Add utang/ }).click()
  await tapPad(page, amount)
  await page.getByRole('button', { name: /Save/ }).click()
  await expect(page.getByText(`Utang added: ₱${amount}`)).toBeVisible()
}

test('edit a customer, remove them (hidden from totals), then restore', async ({ page }) => {
  await customerWithUtang(page, 'Aling Nena', '50')

  await page.getByRole('button', { name: /Edit/ }).click()
  await page.getByLabel('Name', { exact: true }).fill('Aling Nena Cruz')
  await page.getByLabel(/Phone/).fill('09171234567')
  await page.getByRole('button', { name: /Save/ }).click()
  await expect(page.getByRole('heading', { name: 'Aling Nena Cruz' })).toBeVisible()
  await expect(page.getByText('09171234567')).toBeVisible()

  await page.getByRole('button', { name: /Edit/ }).click()
  await expect(page.getByText(/still owes ₱50/)).toBeVisible()
  await page.getByRole('button', { name: /Remove customer/ }).click()
  await expect(page).toHaveURL(/#\/utang$/)
  await expect(page.getByText('Removed Aling Nena Cruz')).toBeVisible()
  await expect(page.getByRole('link', { name: /Aling Nena/ })).toHaveCount(0)
  await expect(await homeSummary(page)).toContainText(/Unpaid utang\s*₱0/)

  await page.goto('#/utang')
  await page.getByRole('button', { name: /Removed \(1\)/ }).click()
  await expect(page.getByText('Owes you: ₱50')).toBeVisible()
  await page.getByRole('button', { name: /Restore/ }).click()
  await expect(page.getByText('Restored Aling Nena Cruz')).toBeVisible()
  await expect(page.getByRole('link', { name: /Aling Nena Cruz/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Removed \(/ })).toHaveCount(0)
})

test('editing a customer asks for the owner PIN when locked', async ({ page }) => {
  await customerWithUtang(page, 'Mang Ben', '20')
  await setPin(page, '1234')
  await page.getByRole('button', { name: /Edit/ }).click()
  await expect(page.getByText('Enter the owner PIN')).toBeVisible()
  await expect(page.getByRole('button', { name: /Remove customer/ })).toHaveCount(0)
  await tapPad(page, '1234')
  await page.getByRole('button', { name: 'OK', exact: true }).click()
  await expect(page.getByRole('button', { name: /Remove customer/ })).toBeVisible()
})

test('a removed product can be restored and sold again', async ({ page }) => {
  await addProduct(page, { name: 'Matches', price: '2' })
  await page.goto('#/products')
  await page.getByRole('link', { name: /Matches/ }).click()
  await page.getByRole('button', { name: /Remove/ }).click()
  await expect(page).toHaveURL(/#\/products$/)
  await expect(page.getByRole('link', { name: /Matches/ })).toHaveCount(0)

  await page.getByRole('button', { name: /Removed \(1\)/ }).click()
  await page.getByRole('button', { name: /Restore/ }).click()
  await expect(page.getByText('Restored Matches')).toBeVisible()
  await expect(page.getByRole('link', { name: /Matches/ })).toBeVisible()
  await page.goto('#/sell')
  await expect(page.getByRole('button', { name: /Matches/ })).toBeVisible()
})
