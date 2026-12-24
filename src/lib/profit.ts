import type { Centavos, Refund, Sale, SaleItem } from './db'
import { cartTotal, lineCost, lineTotal } from './order'

/**
 * A cost of 0 means "cost not entered yet", not "free".
 * Profit only counts items with a known cost, so it is never overstated.
 */
export const hasCost = (i: SaleItem) => i.cost > 0

export interface ProfitSummary {
  profit: Centavos // from items with a known cost
  noCostSales: Centavos // sales total of items with no cost (profit unknown)
  known: boolean // at least one item had a cost
}

/** Splits items into profit (known cost) and sales with no cost. A discount is shared by both parts in proportion. */
function split(items: SaleItem[], discount: Centavos) {
  const subtotal = cartTotal(items)
  let knownSales = 0
  let cost = 0
  for (const i of items) {
    if (!hasCost(i)) continue
    knownSales += lineTotal(i)
    cost += lineCost(i)
  }
  const knownDiscount = subtotal > 0 ? Math.round((discount * knownSales) / subtotal) : 0
  return {
    known: items.some(hasCost),
    profit: knownSales - knownDiscount - cost,
    cost,
    noCostSales: subtotal - knownSales - (discount - knownDiscount),
  }
}

export const itemsProfit = (items: SaleItem[], discount: Centavos = 0): Centavos => split(items, discount).profit

export function profitSummary(sales: Sale[], refunds: Refund[] = []): ProfitSummary {
  let profit = 0
  let noCostSales = 0
  let known = false
  for (const s of sales) {
    const x = split(s.items, s.discount ?? 0)
    profit += x.profit
    noCostSales += x.noCostSales
    known ||= x.known
  }
  for (const r of refunds) {
    const x = split(r.items, cartTotal(r.items) - r.amount)
    // Put back on the shelf: the store only loses the profit. Damaged: it loses the item's cost too.
    profit -= x.profit + (r.restocked ? 0 : x.cost)
    noCostSales -= x.noCostSales
    known ||= x.known
  }
  return { profit, noCostSales: Math.max(0, noCostSales), known }
}
