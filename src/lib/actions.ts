import { db, uid, now, type CartLine, type Centavos, type Customer, type Discount, type Expense, type OpenOrder, type PaymentMethod, type PaymentPart, type Product, type ProductUnit, type Refund, type RefundItem, type Sale, type SaleItem, type Staff } from './db'
import { itemsProfit } from './profit'
import { normalizeBarcode } from './barcode'
import { cartTotal, discountAmount, includedTax, lineTotal, saleParts } from './order'
import { roundQty } from './qty'
import { reverseMoves } from './inventory'

/** Reverses what an action did. Every action that offers an Undo toast returns one. */
export type Undo = () => Promise<void>

/* ---------------- Products ---------------- */

export function newProduct(): Product {
  const t = now()
  return {
    id: uid(), name: '', category: '', baseUnit: 'piece',
    units: [{ id: uid(), name: 'piece', factor: 1, price: 0 }],
    stock: 0, cost: 0, lowStock: 5, favorite: false, archived: false, createdAt: t, updatedAt: t,
  }
}

/** Each barcode belongs to one product unit: take these codes off every other product. */
async function releaseBarcodes(codes: string[], keepProductId: string) {
  if (!codes.length) return
  const others = await db.products.filter((p) => p.id !== keepProductId && p.units.some((u) => u.barcodes?.some((b) => codes.includes(b)))).toArray()
  for (const o of others) {
    const units = o.units.map((u) => ({ ...u, barcodes: u.barcodes?.filter((b) => !codes.includes(b)) }))
    await db.products.update(o.id, { units, updatedAt: now() })
  }
}

export async function saveProduct(p: Product) {
  // Keep the base unit first and in sync with baseUnit. Barcodes are normalized, and each one is kept on one unit only.
  const seen = new Set<string>()
  const units: ProductUnit[] = p.units.map((u, i) => {
    const barcodes = (u.barcodes ?? []).map(normalizeBarcode).filter((b) => b && !seen.has(b) && seen.add(b))
    return { ...(i === 0 ? { ...u, name: p.baseUnit, factor: 1 } : u), barcodes: barcodes.length ? barcodes : undefined }
  })
  await db.transaction('rw', db.products, async () => {
    await releaseBarcodes([...seen], p.id)
    await db.products.put({ ...p, units, updatedAt: now() })
  })
}

/** Remember a scanned barcode for a product unit (taking it off any other product). */
export async function assignBarcode(productId: string, unitId: string, raw: string) {
  const code = normalizeBarcode(raw)
  await db.transaction('rw', db.products, async () => {
    const p = await db.products.get(productId)
    if (!p || !code) return
    await releaseBarcodes([code], productId)
    const units = p.units.map((u) => ({
      ...u,
      barcodes: u.id === unitId ? [...new Set([...(u.barcodes ?? []), code])] : u.barcodes?.filter((b) => b !== code),
    }))
    await db.products.update(productId, { units, updatedAt: now() })
  })
}

/** Undo assignBarcode. */
export async function removeBarcode(productId: string, raw: string) {
  const code = normalizeBarcode(raw)
  await db.transaction('rw', db.products, async () => {
    const p = await db.products.get(productId)
    if (!p) return
    await db.products.update(productId, { units: p.units.map((u) => ({ ...u, barcodes: u.barcodes?.filter((b) => b !== code) })), updatedAt: now() })
  })
}

export async function archiveProduct(id: string, archived = true) {
  await db.products.update(id, { archived, updatedAt: now() })
}

/**
 * Add the starter catalog with stock 0, skipping names the store already has (removed ones too).
 * Starter products the store already has, with no barcode yet, get the catalog barcode.
 * A barcode already used by another product is never taken. Returns the new ids (for Undo) and how many got a barcode.
 */
export async function addStarterProducts(): Promise<{ added: string[]; barcoded: number }> {
  // Loaded only when needed, so the catalog and its pictures stay out of the main bundle.
  const [{ CATALOG }, { ICONS }, { CATALOG_BARCODES }] = await Promise.all([import('./catalog'), import('./catalogIcons'), import('./catalogBarcodes')])
  return db.transaction('rw', db.products, async () => {
    const all = await db.products.toArray()
    const byName = new Map(all.map((p) => [p.name.trim().toLowerCase(), p]))
    const used = new Set(all.flatMap((p) => p.units.flatMap((u) => u.barcodes ?? [])))
    const takeCode = (name: string) => {
      const code = CATALOG_BARCODES[name]
      if (!code || used.has(code)) return undefined
      used.add(code)
      return code
    }
    const t = now()
    let barcoded = 0
    for (const c of CATALOG) {
      const p = byName.get(c.name.toLowerCase())
      if (!p || p.units.some((u) => u.barcodes?.length)) continue
      const code = takeCode(c.name)
      if (!code) continue
      await db.products.update(p.id, { units: p.units.map((u, i) => (i === 0 ? { ...u, barcodes: [code] } : u)), updatedAt: t })
      barcoded++
    }
    const rows: Product[] = CATALOG.filter((c) => !byName.has(c.name.toLowerCase())).map((c) => {
      const code = takeCode(c.name)
      return {
        id: uid(), name: c.name, category: c.category, photo: ICONS[c.icon], baseUnit: c.unit,
        units: [{ id: uid(), name: c.unit, factor: 1, price: c.price, ...(code ? { barcodes: [code] } : {}) }, ...(c.pack ? [{ id: uid(), ...c.pack }] : [])],
        stock: 0, cost: 0, lowStock: 5, favorite: false, archived: false, notStocked: true, createdAt: t, updatedAt: t,
      }
    })
    await db.products.bulkAdd(rows)
    return { added: rows.map((r) => r.id), barcoded }
  })
}

/** Undo addStarterProducts: delete the ones that were never stocked or sold since. */
export async function removeStarterProducts(ids: string[]) {
  await db.transaction('rw', db.products, async () => {
    const rows = await db.products.bulkGet(ids)
    await db.products.bulkDelete(rows.filter((p) => p?.notStocked).map((p) => p!.id))
  })
}

/* ---------------- Sales ---------------- */

export interface CompleteSaleInput {
  items: SaleItem[]
  payment: PaymentMethod
  parts?: PaymentPart[] // when split between methods
  cashReceived?: Centavos
  customerId?: string
  discount?: Discount
  taxRate?: number // percent, VAT already included in the prices
  staff?: Pick<Staff, 'id' | 'name'>
}

/** Receipt numbers go up by one per sale, cancelled sales included. */
async function nextReceiptNo() {
  const last = await db.sales.orderBy('createdAt').last()
  return (last?.no ?? (await db.sales.count())) + 1
}

/** Move stock for sold items: -1 when sold, +1 when put back. */
async function moveSoldStock(items: SaleItem[], direction: 1 | -1, type: 'sale' | 'void' | 'return', refId: string) {
  const t = now()
  for (const item of items) {
    if (!item.productId) continue
    const p = await db.products.get(item.productId)
    if (!p) continue
    const base = roundQty(direction * item.qty * item.factor)
    const stock = roundQty(p.stock + base)
    // A cancelled sale of a product that was never stocked leaves it "not stocked yet" again, not "out".
    const notStocked = type === 'void' && stock === 0 && (await db.stockMoves.where('productId').equals(p.id).filter((m) => m.refId === refId && !!m.first).count()) > 0
    await db.products.update(p.id, { stock, notStocked: notStocked || undefined, updatedAt: t })
    await db.stockMoves.add({ id: uid(), productId: p.id, type, qty: base, refId, ...(type === 'sale' && p.notStocked ? { first: true } : {}), createdAt: t, updatedAt: t })
  }
}

const SALE_TABLES = [db.sales, db.products, db.stockMoves, db.customers, db.utang]

export async function completeSale(input: CompleteSaleInput): Promise<Sale> {
  const t = now()
  const subtotal = cartTotal(input.items)
  const discount = discountAmount(subtotal, input.discount)
  const total = subtotal - discount
  const parts = input.parts?.filter((p) => p.amount > 0)
  if (parts && parts.reduce((s, p) => s + p.amount, 0) !== total) throw new Error('Payments do not add up to the total')
  const sale: Sale = {
    id: uid(), items: input.items, total,
    ...(discount ? { discount, discountLabel: input.discount?.label } : {}),
    ...(input.taxRate ? { taxRate: input.taxRate, tax: includedTax(total, input.taxRate) } : {}),
    ...(input.staff ? { staffId: input.staff.id, staffName: input.staff.name } : {}),
    ...(parts && parts.length > 1 ? { parts } : {}),
    profit: itemsProfit(input.items, discount), payment: parts?.length === 1 ? parts[0].method : input.payment,
    cashReceived: input.cashReceived, customerId: input.customerId, voided: false, createdAt: t, updatedAt: t,
  }
  await db.transaction('rw', SALE_TABLES, async () => {
    sale.no = await nextReceiptNo()
    await db.sales.add(sale)
    await moveSoldStock(sale.items, -1, 'sale', sale.id)
    await chargeSale(sale)
  })
  return sale
}

/** Put the utang part of a sale on the customer's balance. */
async function chargeSale(sale: Sale) {
  const owed = saleParts(sale).find((p) => p.method === 'utang')?.amount
  if (owed && sale.customerId) await chargeUtang(sale.customerId, owed, sale.id)
}

/* ---------------- Open orders (unpaid carts) ---------------- */

/** "Order 1", "Order 2"…: the lowest number not already used by an open order. */
async function nextOrderLabel(label: (n: number) => string) {
  const used = new Set((await db.openOrders.toArray()).map((o) => o.label))
  let n = 1
  while (used.has(label(n))) n++
  return label(n)
}

/**
 * Change the items of open order `id`, creating it if it doesn't exist yet (an empty cart is not saved).
 * One transaction per change, so fast taps or scans never lose an item.
 */
export async function editOrder(id: string, change: (items: CartLine[]) => CartLine[], label: (n: number) => string) {
  await db.transaction('rw', db.openOrders, async () => {
    const t = now()
    const order = await db.openOrders.get(id)
    if (order) {
      const items = change(order.items)
      // An emptied cart is reused for the next customer, who must not get this one's discount.
      await db.openOrders.update(id, { items, ...(items.length ? {} : { discount: undefined }), updatedAt: t })
      return
    }
    const items = change([])
    if (items.length) await db.openOrders.add({ id, label: await nextOrderLabel(label), items, createdAt: t, updatedAt: t })
  })
}

/** Name an order, e.g. "Table 2". Creates an empty order if it isn't saved yet, so a table can be named before ordering. */
export async function renameOrder(id: string, name: string) {
  const label = name.trim()
  if (!label) return
  await db.transaction('rw', db.openOrders, async () => {
    const t = now()
    if (await db.openOrders.get(id)) await db.openOrders.update(id, { label, updatedAt: t })
    else await db.openOrders.add({ id, label, items: [], createdAt: t, updatedAt: t })
  })
}

/** Remove an unpaid order. Returns it, for Undo (restoreOrder). */
export async function closeOrder(id: string): Promise<OpenOrder | undefined> {
  return db.transaction('rw', db.openOrders, async () => {
    const order = await db.openOrders.get(id)
    if (order) await db.openOrders.delete(id)
    return order
  })
}

/** Set or remove (undefined) the discount on an open order. */
export async function setOrderDiscount(id: string, discount: Discount | undefined) {
  await db.openOrders.update(id, { discount, updatedAt: now() })
}

export async function restoreOrder(order: OpenOrder) {
  await db.openOrders.put({ ...order, updatedAt: now() })
}

/** Pay an open order: save the sale and close the order, together. */
export async function payOrder(orderId: string, input: Omit<CompleteSaleInput, 'items' | 'discount'>) {
  return db.transaction('rw', [db.openOrders, ...SALE_TABLES], async () => {
    const order = await db.openOrders.get(orderId)
    if (!order?.items.length) throw new Error('Nothing to pay')
    const sale = await completeSale({ ...input, discount: order.discount, items: order.items.map(({ key: _k, ...item }) => item) })
    await db.openOrders.delete(orderId)
    return { sale, order }
  })
}

/**
 * Cancel a sale: put stock back and remove the utang charge. A sale with returned items can't be cancelled
 * (its stock and money were already partly given back). Returns true if it was cancelled.
 */
export async function voidSale(saleId: string): Promise<boolean> {
  return db.transaction('rw', [...SALE_TABLES, db.refunds], async () => {
    const sale = await db.sales.get(saleId)
    if (!sale || sale.voided || (await db.refunds.where('saleId').equals(saleId).count())) return false
    await db.sales.update(saleId, { voided: true, updatedAt: now() })
    await moveSoldStock(sale.items, 1, 'void', saleId)
    if (sale.customerId) {
      const entry = await db.utang.where('customerId').equals(sale.customerId).filter((e) => e.saleId === saleId && e.type === 'charge').first()
      if (entry) await deleteUtangEntry(entry.id)
    }
    return true
  })
}

/** Undo voidSale. */
export async function unvoidSale(saleId: string) {
  await db.transaction('rw', SALE_TABLES, async () => {
    const sale = await db.sales.get(saleId)
    if (!sale?.voided) return
    await db.sales.update(saleId, { voided: false, updatedAt: now() })
    await moveSoldStock(sale.items, -1, 'sale', saleId)
    await chargeSale(sale)
  })
}

/* ---------------- Returns ---------------- */

/** How many of each sale line can still be returned. */
export const returnable = (sale: Sale, refunds: Refund[]) =>
  sale.items.map((item, line) => roundQty(item.qty - refunds.flatMap((r) => r.items).filter((i) => i.line === line).reduce((s, i) => s + i.qty, 0)))

/** What to give back for these quantities (by sale line), with the sale's discount taken off. Returning everything gives back exactly what was paid. */
export function refundQuote(sale: Sale, refunds: Refund[], qtys: number[]): { items: RefundItem[]; amount: Centavos } {
  const left = returnable(sale, refunds)
  const items: RefundItem[] = sale.items.flatMap((item, line) => {
    const qty = Math.min(qtys[line] ?? 0, left[line])
    return qty > 0 ? [{ ...item, line, qty, amount: Math.round((lineTotal(item) * qty) / item.qty) }] : []
  })
  const remaining = sale.total - refunds.reduce((s, r) => s + r.amount, 0)
  const subtotal = cartTotal(sale.items)
  const everything = left.every((n, line) => n <= (qtys[line] ?? 0))
  const share = subtotal > 0 ? Math.round((cartTotal(items) * sale.total) / subtotal) : 0
  return { items, amount: everything ? remaining : Math.min(remaining, share) }
}

/** Take items back from a customer. `restocked` false = damaged, so not put back on the shelf. */
export async function refundSale(saleId: string, qtys: number[], method: PaymentMethod, restocked: boolean, staffName?: string): Promise<{ refund: Refund; undo: Undo }> {
  const tables = [...SALE_TABLES, db.refunds]
  const refund = await db.transaction('rw', tables, async () => {
    const sale = await db.sales.get(saleId)
    if (!sale || sale.voided) throw new Error('Sale not found')
    const { items, amount } = refundQuote(sale, await db.refunds.where('saleId').equals(saleId).toArray(), qtys)
    if (!items.length) throw new Error('Nothing to return')
    const t = now()
    const row: Refund = { id: uid(), saleId, items, amount, method, restocked, staffName, createdAt: t, updatedAt: t }
    await db.refunds.add(row)
    if (restocked) await moveSoldStock(items, 1, 'return', row.id)
    const customer = method === 'utang' && sale.customerId ? await db.customers.get(sale.customerId) : undefined
    if (customer) {
      await db.utang.add({ id: uid(), customerId: customer.id, type: 'return', amount, saleId, refundId: row.id, createdAt: t, updatedAt: t })
      await db.customers.update(customer.id, { balance: customer.balance - amount, updatedAt: t })
    }
    return row
  })
  const undo = () => db.transaction('rw', tables, async () => {
    if (!(await db.refunds.get(refund.id))) return
    await db.refunds.delete(refund.id)
    await reverseMoves((await db.stockMoves.where('createdAt').aboveOrEqual(refund.createdAt).filter((m) => m.refId === refund.id).toArray()).map((m) => m.id))
    const entry = await db.utang.where('createdAt').aboveOrEqual(refund.createdAt).filter((e) => e.refundId === refund.id).first()
    if (entry) await deleteUtangEntry(entry.id)
  })
  return { refund, undo }
}

/* ---------------- Utang (credit) ---------------- */

export async function addCustomer(name: string, phone = ''): Promise<Customer> {
  const t = now()
  const c: Customer = { id: uid(), name: name.trim(), phone, balance: 0, createdAt: t, updatedAt: t }
  await db.customers.add(c)
  return c
}

export async function updateCustomer(id: string, patch: Pick<Customer, 'name' | 'phone'>) {
  await db.customers.update(id, { name: patch.name.trim(), phone: patch.phone.trim(), updatedAt: now() })
}

/** Soft delete: hides the customer but keeps their history and balance. */
export async function archiveCustomer(id: string, archived = true) {
  await db.customers.update(id, { archived, updatedAt: now() })
}

async function chargeUtang(customerId: string, amount: Centavos, saleId?: string, note?: string) {
  const c = await db.customers.get(customerId)
  if (!c) return ''
  const t = now()
  const id = uid()
  await db.utang.add({ id, customerId, type: 'charge', amount, saleId, note, createdAt: t, updatedAt: t })
  await db.customers.update(customerId, { balance: c.balance + amount, updatedAt: t })
  return id
}

/** Add an utang entry without a sale (e.g. borrowed cash, or an old listahan balance). */
export async function addManualUtang(customerId: string, amount: Centavos, note: string): Promise<string> {
  return db.transaction('rw', db.customers, db.utang, () => chargeUtang(customerId, amount, undefined, note))
}

export async function recordPayment(customerId: string, amount: Centavos): Promise<string> {
  return db.transaction('rw', db.customers, db.utang, async () => {
    const c = await db.customers.get(customerId)
    if (!c) return ''
    const t = now()
    const id = uid()
    await db.utang.add({ id, customerId, type: 'payment', amount, createdAt: t, updatedAt: t })
    await db.customers.update(customerId, { balance: c.balance - amount, updatedAt: t })
    return id
  })
}

/** Remove an utang entry (used for Undo). */
export async function deleteUtangEntry(entryId: string) {
  await db.transaction('rw', db.customers, db.utang, async () => {
    const e = await db.utang.get(entryId)
    if (!e) return
    const c = await db.customers.get(e.customerId)
    if (c) {
      const delta = e.type === 'charge' ? -e.amount : e.amount
      await db.customers.update(c.id, { balance: c.balance + delta, updatedAt: now() })
    }
    await db.utang.delete(entryId)
  })
}

/* ---------------- Expenses ---------------- */

export async function addExpense(type: Expense['type'], amount: Centavos, note: string) {
  const t = now()
  const e: Expense = { id: uid(), type, amount, note, createdAt: t, updatedAt: t }
  await db.expenses.add(e)
  return e
}

/* ---------------- Staff ---------------- */

export async function saveStaff(row: { id?: string; name: string; pin: string }) {
  const t = now()
  const patch = { name: row.name.trim(), pin: row.pin, updatedAt: t }
  if (row.id) await db.staff.update(row.id, patch)
  else await db.staff.add({ id: uid(), ...patch, createdAt: t })
}

export async function archiveStaff(id: string, archived = true) {
  await db.staff.update(id, { archived, updatedAt: now() })
}

/* ---------------- Cash drawer ---------------- */

/** Set the opening cash for a day ('YYYY-MM-DD'). Returns the previous amount (undefined if none), for Undo. */
export async function setOpeningCash(date: string, amount: Centavos | undefined): Promise<Centavos | undefined> {
  return db.transaction('rw', db.cashDays, async () => {
    const existing = await db.cashDays.where('date').equals(date).first()
    const t = now()
    if (amount === undefined) {
      if (existing) await db.cashDays.delete(existing.id)
    } else if (existing) {
      await db.cashDays.update(existing.id, { openingCash: amount, updatedAt: t })
    } else {
      await db.cashDays.add({ id: uid(), date, openingCash: amount, createdAt: t, updatedAt: t })
    }
    return existing?.openingCash
  })
}

/** Save what was counted in the drawer at the end of the day. Returns the previous count, for Undo. */
export async function setCountedCash(date: string, amount: Centavos | undefined): Promise<Centavos | undefined> {
  return db.transaction('rw', db.cashDays, async () => {
    const existing = await db.cashDays.where('date').equals(date).first()
    const t = now()
    if (existing) await db.cashDays.update(existing.id, { countedCash: amount, updatedAt: t })
    else if (amount !== undefined) await db.cashDays.add({ id: uid(), date, openingCash: 0, countedCash: amount, createdAt: t, updatedAt: t })
    return existing?.countedCash
  })
}
