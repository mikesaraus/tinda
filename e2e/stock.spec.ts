import { test, expect, addProduct } from './helpers'

test('selling past the recorded stock is allowed and flagged', async ({ page }) => {
  await addProduct(page, { name: 'Candy', price: '1', stock: '1' })
  await addProduct(page, { name: 'Bread', price: '5', stock: '10' })

  await page.goto('#/sell')
  const candy = page.getByRole('button', { name: /Candy/ }).first()
  for (let i = 0; i < 3; i++) await candy.click()
  await page.getByRole('button', { name: /^\d+ items?$/ }).click()
  await expect(page.getByText(/Stock says only 1 piece/)).toBeVisible()
  await page.getByRole('button', { name: /^Pay/ }).last().click()
  await page.getByRole('button', { name: 'Exact' }).click()
  await page.getByRole('button', { name: /Done/ }).click()
  await expect(page.getByText('Sale saved: ₱3')).toBeVisible()

  await page.goto('#/products')
  const rows = page.locator('ul li')
  await expect(rows.first()).toContainText('Candy')
  await expect(rows.first()).toContainText('Check count')
  await expect(rows.first()).toContainText('-2 piece')
  await expect(page.getByRole('link', { name: /Bread/ })).not.toContainText('Check count')

  await page.getByRole('link', { name: /Candy/ }).click()
  await expect(page.getByText(/Stock is below 0/)).toBeVisible()
})
