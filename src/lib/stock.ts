import type { Product, StockMove } from './db'
import { fmtQty, roundQty } from './qty'

/** "26 piece (2 pack + 2)": shows stock in the largest unit too. */
export function stockLabel(p: Product) {
  const big = [...p.units].sort((a, b) => b.factor - a.factor)[0]
  const base = `${fmtQty(p.stock)} ${p.baseUnit}`
  if (!big || big.factor <= 1 || p.stock < big.factor) return base
  const whole = Math.floor(p.stock / big.factor)
  const rest = roundQty(p.stock - whole * big.factor)
  return `${base} (${fmtQty(whole)} ${big.name}${rest ? ` + ${fmtQty(rest)}` : ''})`
}

/** At or below the warning level. Starter items never stocked yet are not "running low". */
export const isLow = (p: Product) => !p.notStocked && p.stock <= p.lowStock

/** Matches a search by name, item code (SKU) or barcode. `q` must be trimmed and lower case. */
export const matchesSearch = (p: Product, q: string) =>
  !q || p.name.toLowerCase().includes(q) || !!p.sku?.toLowerCase().includes(q) || (/^\d{4,}$/.test(q) && p.units.some((u) => u.barcodes?.some((b) => b.includes(q))))

/** What the stock cost the store. Stock below 0 is a wrong count, not negative money. */
export const costValue = (p: Product) => Math.round(Math.max(0, p.stock) * p.cost)

/** What the stock would sell for, at the base unit's price. */
export const retailValue = (p: Product) => Math.round(Math.max(0, p.stock) * p.units[0].price)

/**
 * The stock left after each move, worked back from the stock now. `moves` are one product's, newest first.
 * Nothing extra is stored, so it also works for moves recorded before this existed.
 */
export function withBalance(moves: StockMove[], stockNow: number) {
  let balance = stockNow
  return moves.map((move) => {
    const row = { move, balance: roundQty(balance) }
    balance -= move.qty
    return row
  })
}

export const SALES_WINDOW_DAYS = 30
const DAY = 86_400_000

/** Base units sold per product (net of cancelled sales and returns) from the moves of the last 30 days. */
export function soldByProduct(moves: StockMove[]) {
  const sold = new Map<string, number>()
  for (const m of moves) {
    if (m.type === 'sale' || m.type === 'void' || m.type === 'return') sold.set(m.productId, (sold.get(m.productId) ?? 0) - m.qty)
  }
  return sold
}

export interface Reorder {
  product: Product
  perDay: number // average sold per day
  daysLeft?: number // undefined = not selling
  onOrder: number
  suggest: number // base units to buy, 0 = enough
}

/**
 * How much to buy so stock lasts `coverDays`, on top of the warning level. Counts what is already on order.
 * A new product is averaged over the days since it was added, so its first week doesn't look slow.
 */
export function reorderFor(product: Product, sold: number, onOrder: number, coverDays: number, now = Date.now()): Reorder {
  const age = Math.max(1, Math.min(SALES_WINDOW_DAYS, Math.ceil((now - product.createdAt) / DAY)))
  const perDay = Math.max(0, sold) / age
  const stock = Math.max(0, product.stock)
  const daysLeft = perDay > 0 ? stock / perDay : undefined
  const target = perDay * coverDays + product.lowStock
  const needed = !product.notStocked && product.stock + onOrder <= product.lowStock + perDay * Math.min(3, coverDays)
  const suggest = needed ? Math.max(0, Math.ceil(target - product.stock - onOrder)) : 0
  return { product, perDay, daysLeft, onOrder, suggest }
}

/** Notes the app writes itself, shown in the chosen language. 'Count' is from older versions. */
export const MOVE_NOTES = ['starting', 'fullCount', 'import'] as const
export const isMoveNote = (note: string): note is (typeof MOVE_NOTES)[number] => (MOVE_NOTES as readonly string[]).includes(note)
