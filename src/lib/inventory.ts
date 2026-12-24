import { db, now, uid, type Centavos, type OutReason, type Product, type ProductUnit, type PurchaseItem, type PurchaseOrder, type StockCount, type StockMove, type Supplier } from './db'
import type { Undo } from './actions'
import { soonest } from './expiry'
import { roundQty } from './qty'
import { loadSettings } from './settings'

/* All stock changes other than sales: restock, count, stock out, purchase orders and full stock counts. */

const STOCK_TABLES = [db.products, db.stockMoves]
const COUNT_TABLES = [...STOCK_TABLES, db.counts]

/** Take back moves: put each product's stock back by the same amount, and delete the move. Sales made since are kept. */
export async function reverseMoves(ids: string[]) {
  for (const m of await db.stockMoves.bulkGet(ids)) {
    if (!m) continue
    const p = await db.products.get(m.productId)
    const stock = p && roundQty(p.stock - m.qty)
    if (p) await db.products.update(p.id, { stock, ...(m.first && stock === 0 ? { notStocked: true } : {}), updatedAt: now() })
    await db.stockMoves.delete(m.id)
  }
}

/**
 * The recorded stock was corrected by `diff` (a count, not goods moving). A stock count still open must compare
 * with the corrected record, or finishing it would apply the same difference again. Needs `db.counts` in the transaction.
 */
export async function shiftOpenCounts(productId: string, diff: number) {
  for (const count of await db.counts.where('status').equals('open').toArray()) {
    const line = count.lines[productId]
    if (line && diff) await db.counts.update(count.id, { lines: { ...count.lines, [productId]: { ...line, expected: roundQty(line.expected + diff) } }, updatedAt: now() })
  }
}

/**
 * The cost per base unit after buying more. 'latest' uses the new price for all stock;
 * 'average' blends it with what is already on the shelf.
 */
export function newCost(p: Product, base: number, unitCost: Centavos | undefined, method: 'latest' | 'average'): Centavos {
  if (!unitCost) return p.cost
  if (method === 'latest' || p.stock <= 0 || !p.cost) return unitCost
  return Math.round((p.stock * p.cost + base * unitCost) / (p.stock + base))
}

interface RestockInput {
  productId: string
  qty: number // in `factor` units
  factor: number
  costPerUnit?: Centavos
  expiry?: string // 'YYYY-MM-DD'
  supplierId?: string
  refId?: string
}

/** Adds stock inside the caller's transaction, and returns how to take it back. */
async function applyRestock({ productId, qty, factor, costPerUnit, expiry, supplierId, refId }: RestockInput): Promise<Undo | undefined> {
  const p = await db.products.get(productId)
  const base = roundQty(qty * factor)
  if (!p || base <= 0) return undefined
  const unitCost = costPerUnit ? Math.round(costPerUnit / factor) : undefined
  const t = now()
  const after = {
    cost: newCost(p, base, unitCost, loadSettings().costing),
    // The product keeps the soonest date still on the shelf, or takes the new date if the shelf was empty.
    expiry: expiry ? (p.stock > 0 ? soonest(p.expiry, expiry) : expiry) : p.expiry,
  }
  await db.products.update(productId, { ...after, stock: roundQty(p.stock + base), notStocked: undefined, updatedAt: t })
  const move: StockMove = { id: uid(), productId, type: 'restock', qty: base, unitCost, supplierId, refId, createdAt: t, updatedAt: t }
  await db.stockMoves.add(move)
  return async () => {
    await reverseMoves([move.id])
    const cur = await db.products.get(productId)
    if (!cur) return
    // Only put back a cost or date that nothing has changed since.
    await db.products.update(productId, {
      cost: cur.cost === after.cost ? p.cost : cur.cost,
      expiry: cur.expiry === after.expiry ? p.expiry : cur.expiry,
      notStocked: p.notStocked,
    })
  }
}

/** Add stock. qty is in `unit`; costPerUnit (optional) is what was paid per `unit`. */
export async function restock(productId: string, qty: number, unit: ProductUnit, opts: { costPerUnit?: Centavos; expiry?: string; supplierId?: string } = {}): Promise<Undo> {
  const undo = await db.transaction('rw', STOCK_TABLES, () => applyRestock({ productId, qty, factor: unit.factor, ...opts }))
  return () => db.transaction('rw', STOCK_TABLES, async () => { await undo?.() })
}

/** Set stock to an exact counted amount (base units). */
export async function setStockCount(productId: string, counted: number, note?: string): Promise<Undo> {
  const done = await db.transaction('rw', COUNT_TABLES, async () => {
    const p = await db.products.get(productId)
    if (!p) return
    const diff = roundQty(counted - p.stock)
    if (diff === 0 && !p.notStocked) return
    const t = now()
    await db.products.update(productId, { stock: roundQty(counted), notStocked: undefined, updatedAt: t })
    const id = uid()
    if (diff) await db.stockMoves.add({ id, productId, type: 'adjust', qty: diff, note, createdAt: t, updatedAt: t })
    await shiftOpenCounts(productId, diff)
    return { id, diff, notStocked: p.notStocked }
  })
  return () => db.transaction('rw', COUNT_TABLES, async () => {
    if (!done) return
    await reverseMoves([done.id])
    await shiftOpenCounts(productId, -done.diff)
    if (done.notStocked) await db.products.update(productId, { notStocked: true })
  })
}

/** Take stock out without a sale: damaged, expired, lost, used by the store, or returned to the supplier. */
export async function stockOut(productId: string, qty: number, unit: ProductUnit, reason: OutReason, note = ''): Promise<Undo> {
  const id = uid()
  await db.transaction('rw', STOCK_TABLES, async () => {
    const p = await db.products.get(productId)
    if (!p) return
    const base = roundQty(qty * unit.factor)
    const t = now()
    await db.products.update(productId, { stock: roundQty(p.stock - base), notStocked: undefined, updatedAt: t })
    await db.stockMoves.add({ id, productId, type: 'out', qty: -base, unitCost: p.cost || undefined, reason, note: note || undefined, ...(p.notStocked ? { first: true } : {}), createdAt: t, updatedAt: t })
  })
  return () => db.transaction('rw', STOCK_TABLES, () => reverseMoves([id]))
}

/* ---------------- Full stock count ---------------- */

/** Only one count is open at a time: if there is one already, it goes on. */
export async function startCount(category: string): Promise<string> {
  return db.transaction('rw', db.counts, async () => {
    const open = await db.counts.where('status').equals('open').first()
    if (open) return open.id
    const t = now()
    const id = uid()
    await db.counts.add({ id, status: 'open', category, lines: {}, createdAt: t, updatedAt: t })
    return id
  })
}

/** Open a finished or discarded count again. If a new one was started meanwhile, they become one (the newer numbers win). */
async function reopenCount(count: StockCount) {
  const open = await db.counts.where('status').equals('open').filter((c) => c.id !== count.id).first()
  if (!open) return void (await db.counts.put({ ...count, status: 'open', finishedAt: undefined, updatedAt: now() }))
  await db.counts.delete(count.id)
  await db.counts.update(open.id, { lines: { ...count.lines, ...open.lines }, category: open.category === count.category ? open.category : '', updatedAt: now() })
}

/** Save one counted product (undefined clears it). The recorded stock is saved with it, so later sales don't look like a difference. */
export async function setCountLine(countId: string, productId: string, counted: number | undefined) {
  await db.transaction('rw', db.counts, db.products, async () => {
    const [count, p] = await Promise.all([db.counts.get(countId), db.products.get(productId)])
    if (!count || !p) return
    const lines = { ...count.lines }
    if (counted === undefined) delete lines[productId]
    else lines[productId] = { counted: roundQty(counted), expected: p.stock }
    await db.counts.update(countId, { lines, updatedAt: now() })
  })
}

/** Apply a stock count: each product's stock changes by (counted − recorded). Products not counted stay as they are. */
export async function finishCount(countId: string): Promise<{ changed: number; undo: Undo }> {
  const { moves, first } = await db.transaction('rw', COUNT_TABLES, async () => {
    const count = await db.counts.get(countId)
    const moves: StockMove[] = []
    const first: string[] = [] // products this count stocked for the first time
    if (count?.status !== 'open') return { moves, first }
    const t = now()
    for (const [productId, line] of Object.entries(count.lines)) {
      const p = await db.products.get(productId)
      if (!p) continue
      const diff = roundQty(line.counted - line.expected)
      if (p.notStocked) first.push(productId)
      if (diff || p.notStocked) await db.products.update(productId, { stock: roundQty(p.stock + diff), notStocked: undefined, updatedAt: t })
      if (diff) moves.push({ id: uid(), productId, type: 'adjust', qty: diff, unitCost: p.cost || undefined, note: 'fullCount', refId: countId, createdAt: t, updatedAt: t })
    }
    await db.stockMoves.bulkAdd(moves)
    await db.counts.update(countId, { status: 'done', finishedAt: t, updatedAt: t })
    return { moves, first }
  })
  const undo = () => db.transaction('rw', COUNT_TABLES, async () => {
    const count = await db.counts.get(countId)
    if (count?.status !== 'done') return
    await reverseMoves(moves.map((m) => m.id))
    for (const m of moves) await shiftOpenCounts(m.productId, -m.qty)
    for (const id of first) await db.products.update(id, { notStocked: true })
    await reopenCount(count)
  })
  return { changed: moves.length, undo }
}

/** Throw away an unfinished count. Stock is not touched. */
export async function discardCount(countId: string): Promise<Undo> {
  const count = await db.counts.get(countId)
  await db.counts.delete(countId)
  return () => db.transaction('rw', db.counts, async () => { if (count) await reopenCount(count) })
}

/* ---------------- Suppliers ---------------- */

export async function saveSupplier(row: { id?: string; name: string; phone: string; note: string }): Promise<string> {
  const t = now()
  const patch: Pick<Supplier, 'name' | 'phone' | 'note' | 'updatedAt'> = { name: row.name.trim(), phone: row.phone.trim(), note: row.note.trim(), updatedAt: t }
  const id = row.id ?? uid()
  if (row.id) await db.suppliers.update(row.id, patch)
  else await db.suppliers.add({ id, ...patch, createdAt: t })
  return id
}

export async function archiveSupplier(id: string, archived = true) {
  await db.suppliers.update(id, { archived, updatedAt: now() })
}

/* ---------------- Purchase orders ---------------- */

/** An order line for `base` base units, in the product's biggest unit (you buy by the case, not by the piece). */
export function purchaseItem(p: Product, base: number): PurchaseItem {
  const unit = [...p.units].sort((a, b) => b.factor - a.factor)[0]
  return { productId: p.id, name: p.name, unitId: unit.id, unitName: unit.name, factor: unit.factor, qty: Math.max(1, Math.ceil(base / unit.factor)), received: 0, cost: Math.round(p.cost * unit.factor) }
}

export async function createPurchase(supplier: Pick<Supplier, 'id' | 'name'> | undefined, items: PurchaseItem[]): Promise<string> {
  return db.transaction('rw', db.purchases, async () => {
    const t = now()
    const id = uid()
    const no = Math.max(0, ...(await db.purchases.toArray()).map((o) => o.no)) + 1
    await db.purchases.add({ id, no, supplierId: supplier?.id, supplierName: supplier?.name ?? '', status: 'draft', items, note: '', createdAt: t, updatedAt: t })
    return id
  })
}

/** Change a purchase order that is not received yet. One transaction per change, so fast taps are never lost. */
export async function editPurchase(id: string, change: (o: PurchaseOrder) => Partial<PurchaseOrder>) {
  await db.transaction('rw', db.purchases, async () => {
    const o = await db.purchases.get(id)
    if (o) await db.purchases.update(id, { ...change(o), updatedAt: now() })
  })
}

export async function deletePurchase(id: string): Promise<Undo> {
  const o = await db.purchases.get(id)
  await db.purchases.delete(id)
  return async () => { if (o) await db.purchases.put(o) }
}

export const isFullyReceived = (items: PurchaseItem[]) => items.every((i) => i.received >= i.qty)

/** Receive a delivery: adds the stock at the price paid. The order stays open until everything has arrived. */
export async function receivePurchase(id: string, lines: { qty: number; cost: Centavos; expiry?: string }[]): Promise<Undo> {
  const tables = [...STOCK_TABLES, db.purchases]
  const { undos, before } = await db.transaction('rw', tables, async () => {
    const before = await db.purchases.get(id)
    const undos: Undo[] = []
    if (!before) return { undos, before }
    const items = before.items.map((i) => ({ ...i }))
    for (const [n, line] of lines.entries()) {
      const item = items[n]
      if (!item || line.qty <= 0) continue
      const undo = await applyRestock({ productId: item.productId, qty: line.qty, factor: item.factor, costPerUnit: line.cost || undefined, expiry: line.expiry, supplierId: before.supplierId, refId: id })
      if (undo) undos.push(undo)
      item.received = roundQty(item.received + line.qty)
      if (line.cost) item.cost = line.cost
    }
    const done = isFullyReceived(items)
    const t = now()
    await db.purchases.update(id, { items, status: done ? 'received' : 'ordered', orderedAt: before.orderedAt ?? t, receivedAt: done ? t : undefined, updatedAt: t })
    return { undos, before }
  })
  return () => db.transaction('rw', tables, async () => {
    for (const undo of undos.reverse()) await undo()
    if (before) await db.purchases.put(before)
  })
}

/** Base units still to arrive per product, from orders already sent to a supplier. */
export function onOrderByProduct(orders: PurchaseOrder[]) {
  const map = new Map<string, number>()
  for (const o of orders) {
    if (o.status !== 'ordered') continue
    for (const i of o.items) map.set(i.productId, (map.get(i.productId) ?? 0) + Math.max(0, i.qty - i.received) * i.factor)
  }
  return map
}
