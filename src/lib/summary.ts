import { db, type PaymentMethod, type Refund, type Sale, type SaleItem } from './db'
import { lineTotal, saleParts } from './order'
import { profitSummary } from './profit'
import { dayKey } from './money'

const DAY = 86_400_000

export interface Row { name: string; qty: number; total: number }

/** Adds sold items (and takes off returned ones) into rows by `keyOf`, biggest sales first. */
function tally(sales: Sale[], refunds: Refund[], keyOf: (i: SaleItem) => string): Row[] {
  const rows = new Map<string, Row>()
  const put = (i: SaleItem, sign: 1 | -1) => {
    const name = keyOf(i)
    const row = rows.get(name) ?? { name, qty: 0, total: 0 }
    row.qty += sign * i.qty
    row.total += sign * lineTotal(i)
    rows.set(name, row)
  }
  for (const s of sales) for (const i of s.items) put(i, 1)
  for (const r of refunds) for (const i of r.items) put(i, -1)
  return [...rows.values()].filter((r) => r.qty > 0 || r.total > 0).sort((a, b) => b.total - a.total)
}

/** Every number for a period [from, to). Home and Report both use this, so they always agree. */
export async function summarize(from: number, to: number) {
  const inRange = [from, to, true, false] as const
  const [all, refunds, utang, expenses, moves, products] = await Promise.all([
    db.sales.where('createdAt').between(...inRange).toArray(),
    db.refunds.where('createdAt').between(...inRange).toArray(),
    db.utang.where('createdAt').between(...inRange).toArray(),
    db.expenses.where('createdAt').between(...inRange).toArray(),
    db.stockMoves.where('createdAt').between(...inRange).filter((m) => m.type === 'out').toArray(),
    db.products.toArray(),
  ])
  const sales = all.filter((s) => !s.voided)
  // The sale behind each return may be from before this period.
  const refundedSales = new Map((await db.sales.bulkGet(refunds.map((r) => r.saleId))).filter((s) => !!s).map((s) => [s.id, s]))
  const sum = <T,>(rows: T[], f: (x: T) => number) => rows.reduce((s, x) => s + f(x), 0)
  const spentOn = (type: string) => sum(expenses.filter((e) => e.type === type), (e) => e.amount)

  const byMethod: Record<PaymentMethod, number> = { cash: 0, gcash: 0, card: 0, utang: 0 }
  for (const s of sales) for (const p of saleParts(s)) byMethod[p.method] += p.amount
  for (const r of refunds) byMethod[r.method] -= r.amount

  const refunded = sum(refunds, (r) => r.amount)
  const total = sum(sales, (s) => s.total) - refunded
  const category = new Map(products.map((p) => [p.id, p.category]))
  const staff = new Map<string, { name: string; count: number; total: number }>()
  const credit = (s: Sale, count: number, amount: number) => {
    const row = staff.get(s.staffId ?? '') ?? { name: s.staffName ?? '', count: 0, total: 0 }
    staff.set(s.staffId ?? '', { ...row, count: row.count + count, total: row.total + amount })
  }
  for (const s of sales) credit(s, 1, s.total)
  // Returns come off the cashier who made the sale, so the rows add up to the total.
  for (const r of refunds) { const s = refundedSales.get(r.saleId); if (s) credit(s, 0, -r.amount) }

  return {
    from, to, all, sales, refunds,
    total,
    count: sales.length,
    average: sales.length ? Math.round(sum(sales, (s) => s.total) / sales.length) : 0,
    refunded,
    discounts: sum(sales, (s) => s.discount ?? 0),
    // VAT on returned items goes back too, in proportion.
    tax: sum(sales, (s) => s.tax ?? 0) - sum(refunds, (r) => { const s = refundedSales.get(r.saleId); return s?.tax && s.total ? Math.round((s.tax * r.amount) / s.total) : 0 }),
    ...profitSummary(sales, refunds),
    byMethod,
    collected: sum(utang.filter((e) => e.type === 'payment'), (e) => e.amount),
    spent: spentOn('expense'), ownerTook: spentOn('owner_take'), stockBought: spentOn('stock'),
    stockLoss: sum(moves.filter((m) => m.reason !== 'supplier'), (m) => Math.round(-m.qty * (m.unitCost ?? 0))),
    byProduct: tally(sales, refunds, (i) => (i.unitName === '-' ? i.name : `${i.name} (${i.unitName})`)),
    byCategory: tally(sales, refunds, (i) => (i.productId && category.get(i.productId)) || ''),
    byStaff: [...staff.values()].sort((a, b) => b.total - a.total),
  }
}

export type Summary = Awaited<ReturnType<typeof summarize>>

export interface Point { key: string; at: number; value: number }

/** Net sales per hour for one day (from the first to the last hour with sales), or per day for longer periods. */
export function salesOverTime(s: Pick<Summary, 'sales' | 'refunds'>, from: number, to: number): Point[] {
  const end = Math.min(to, Date.now() + 1)
  const hourly = to - from <= DAY
  const events = [...s.sales.map((x) => ({ at: x.createdAt, v: x.total })), ...s.refunds.map((x) => ({ at: x.createdAt, v: -x.amount }))]
  if (hourly) {
    if (!events.length) return []
    const hours = new Map<number, number>()
    for (const e of events) { const h = new Date(e.at).getHours(); hours.set(h, (hours.get(h) ?? 0) + e.v) }
    const first = Math.min(8, ...hours.keys())
    const last = Math.max(17, ...hours.keys())
    return Array.from({ length: last - first + 1 }, (_, i) => {
      const at = new Date(from)
      at.setHours(first + i)
      return { key: String(first + i), at: at.getTime(), value: hours.get(first + i) ?? 0 }
    })
  }
  const days = new Map<string, number>()
  for (const e of events) days.set(dayKey(e.at), (days.get(dayKey(e.at)) ?? 0) + e.v)
  const points: Point[] = []
  for (const d = new Date(from); d.getTime() < end; d.setDate(d.getDate() + 1)) points.push({ key: dayKey(d.getTime()), at: d.getTime(), value: days.get(dayKey(d.getTime())) ?? 0 })
  return points
}
