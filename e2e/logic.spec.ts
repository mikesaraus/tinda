import { test, expect } from '@playwright/test'
import type { Product, Refund, Sale, SaleItem, StockMove } from '../src/lib/db'
import { parseCsv, toCsv } from '../src/lib/csv'
import { toCentavos } from '../src/lib/money'
import { discountAmount, includedTax, lineTotal } from '../src/lib/order'
import { itemsProfit, profitSummary } from '../src/lib/profit'
import { reorderFor, withBalance } from '../src/lib/stock'

// Money and stock rules on their own, without a browser.
const DAY = 86_400_000
const item = (patch: Partial<SaleItem> = {}): SaleItem => ({ productId: 'p', name: 'Rice', unitName: 'kilo', factor: 1, qty: 1, price: 5000, cost: 4000, ...patch })
const sale = (items: SaleItem[], discount = 0) => ({ items, discount }) as Sale
const product = (patch: Partial<Product> = {}) => ({ id: 'p', stock: 0, lowStock: 5, createdAt: 0, units: [], ...patch }) as unknown as Product

test('amounts are always whole centavos', () => {
  expect(lineTotal(item({ price: 5233, qty: 0.333 }))).toBe(1743)
  expect(lineTotal(item({ qty: 0.962, amount: 5000 }))).toBe(5000) // sold as "₱50 of rice"
  expect(includedTax(11200, 12)).toBe(1200)
})

test('a discount never goes below zero and is taken off the profit', () => {
  expect(discountAmount(10000, { type: 'percent', value: 20 })).toBe(2000)
  expect(discountAmount(10000, { type: 'amount', value: 99999 })).toBe(10000)
  expect(itemsProfit([item()], 500)).toBe(500)
  // half the sale has no cost: half the discount belongs to it
  expect(profitSummary([sale([item(), item({ cost: 0 })], 1000)])).toEqual({ profit: 500, noCostSales: 4500, known: true })
})

test('returned items take back their profit; damaged ones also lose their cost', () => {
  const refund = (restocked: boolean) => ({ items: [{ ...item(), line: 0 }], amount: 5000, restocked }) as Refund
  expect(profitSummary([sale([item({ qty: 2 })])], [refund(true)]).profit).toBe(1000)
  expect(profitSummary([sale([item({ qty: 2 })])], [refund(false)]).profit).toBe(-3000)
})

test('the stock card balance is worked back from the stock now', () => {
  const moves = [-2, -3, 10].map((qty) => ({ qty }) as StockMove)
  expect(withBalance(moves, 5).map((r) => r.balance)).toEqual([5, 7, 10])
})

test('what to buy: covers the chosen days, counts what is on the way, and leaves enough alone', () => {
  const now = 100 * DAY
  const buy = (stock: number, sold: number, onOrder = 0, patch: Partial<Product> = {}) => reorderFor(product({ stock, ...patch }), sold, onOrder, 14, now).suggest
  expect(buy(5, 30)).toBe(14) // 1 a day × 14 days + 5 warning − 5 in stock
  expect(buy(5, 30, 14)).toBe(0) // already ordered
  expect(buy(50, 30)).toBe(0)
  expect(buy(-3, 0)).toBe(8) // not selling, but below the warning level
  expect(buy(0, 0, 0, { notStocked: true })).toBe(0)
  expect(reorderFor(product({ stock: 10, createdAt: now - 5 * DAY }), 10, 0, 14, now).daysLeft).toBe(5) // new product: averaged over 5 days, not 30
})

test('CSV survives quotes, commas, new lines and Excel semicolons', () => {
  const rows = [['Name', 'Note'], ['Candy "big", 50s', 'two\nlines']]
  expect(parseCsv(toCsv(rows))).toEqual(rows)
  expect(parseCsv('\uFEFFName;Price\r\nCandy;1\r\n\r\n')).toEqual([['Name', 'Price'], ['Candy', '1']])
  expect(toCsv([['=HYPERLINK("x")', -5, '="4800016052132"']])).toBe('"\'=HYPERLINK(""x"")","-5","=""4800016052132"""') // names can't run as formulas
})

test('a comma is a thousand separator or a decimal point, depending on the digits after it', () => {
  expect(['1,250', '1,250.50', '12,50', '₱12,5', '9.75', ''].map(toCentavos)).toEqual([125000, 125050, 1250, 1250, 975, 0])
})
