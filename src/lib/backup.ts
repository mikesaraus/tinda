import { db, uid, now, ALL_TABLES, type Product, type ProductUnit, type Staff, type StockMove } from './db'
import type { Undo } from './actions'
import { looksLikeBarcode, normalizeBarcode } from './barcode'
import { download, downloadCsv, parseCsv } from './csv'
import { dayKey, toCentavos } from './money'
import { cartTotal, lineTotal, saleParts } from './order'
import { reverseMoves, shiftOpenCounts } from './inventory'
import { roundQty } from './qty'
import { loadSettings, type Settings } from './settings'

const BACKUP_KEY = 'lastBackupAt'

export const lastBackupAt = () => Number(localStorage.getItem(BACKUP_KEY) || 0)

const stamp = () => dayKey(now())

/* ---------------- Backup ---------------- */

/** All records and the store's settings. PINs are left out: the file is often sent through chat or email. */
export async function exportBackup() {
  const data: Record<string, unknown[]> = {}
  await db.transaction('r', ALL_TABLES.map((n) => db.table(n)), async () => {
    for (const name of ALL_TABLES) data[name] = await db.table(name).toArray()
  })
  data.staff = (data.staff as Staff[]).map((s) => ({ ...s, pin: '' }))
  const { pin: _pin, ...settings } = loadSettings()
  download(`tindahan-backup-${stamp()}.json`, JSON.stringify({ app: 'tindahan-pos', version: 2, exportedAt: now(), settings, data }), 'application/json')
  localStorage.setItem(BACKUP_KEY, String(now()))
}

async function replaceAll(data: Record<string, unknown>) {
  await db.transaction('rw', ALL_TABLES.map((n) => db.table(n)), async () => {
    for (const name of ALL_TABLES) {
      await db.table(name).clear()
      const rows = data[name]
      if (Array.isArray(rows)) await db.table(name).bulkAdd(rows)
    }
  })
}

/**
 * Replaces ALL records with the backup file's. The file is checked first, so a bad file changes nothing.
 * Returns the backup's settings (backups made before they were included have none) and an Undo.
 */
export async function importBackup(file: File): Promise<{ settings: Partial<Settings>; undo: Undo }> {
  const json = JSON.parse(await file.text())
  const data = json?.data
  if (json?.app !== 'tindahan-pos' || !data || !Array.isArray(data.products) || !Array.isArray(data.sales)) throw new Error('Not a Tindahan backup file')
  for (const name of ALL_TABLES) {
    if (data[name] !== undefined && !(Array.isArray(data[name]) && data[name].every((r: { id?: unknown }) => typeof r?.id === 'string'))) throw new Error('Not a Tindahan backup file')
  }
  const before: Record<string, unknown[]> = {}
  for (const name of ALL_TABLES) before[name] = await db.table(name).toArray()
  // Staff PINs aren't in the file: keep the ones already on this device.
  const pins = new Map((before.staff as Staff[]).map((s) => [s.id, s.pin]))
  const staff = ((data.staff ?? []) as Staff[]).map((s) => ({ ...s, pin: s.pin || pins.get(s.id) || '' }))
  await replaceAll({ ...data, staff })
  const { pin: _pin, ...settings } = (json.settings ?? {}) as Partial<Settings>
  return { settings, undo: () => replaceAll(before) }
}

/* ---------------- Exports to Excel / Sheets ---------------- */

/** Plain numbers (no peso sign), so spreadsheets can add them up. */
const pesoCell = (c: number) => String(c / 100)

export async function exportSalesCsv() {
  const sales = await db.sales.orderBy('createdAt').toArray()
  const rows: string[][] = [['Date', 'Receipt', 'Item', 'Unit', 'Qty', 'Price', 'Line total', 'Payment', 'Sale discount', 'Cashier', 'Voided']]
  for (const s of sales) {
    s.items.forEach((i, n) => {
      const pay = saleParts(s).map((p) => p.method).join(' + ')
      // The discount is for the whole sale, so it is only on its first row (the column still adds up).
      rows.push([new Date(s.createdAt).toLocaleString(), s.no ? String(s.no) : '', i.name, i.unitName, String(i.qty), pesoCell(i.price), pesoCell(lineTotal(i)), pay, n === 0 && s.discount ? pesoCell(s.discount) : '', s.staffName ?? '', s.voided ? 'yes' : ''])
    })
  }
  for (const r of await db.refunds.orderBy('createdAt').toArray()) {
    const no = sales.find((s) => s.id === r.saleId)?.no
    const discount = cartTotal(r.items) - r.amount // the part of the sale's discount that goes back with these items
    r.items.forEach((i, n) => rows.push([new Date(r.createdAt).toLocaleString(), no ? String(no) : '', i.name, i.unitName, String(-i.qty), pesoCell(i.price), pesoCell(-lineTotal(i)), r.method, n === 0 && discount ? pesoCell(-discount) : '', r.staffName ?? '', '']))
  }
  downloadCsv(`tindahan-sales-${stamp()}.csv`, rows)
}

/** ="4800016052132" keeps every digit as text in Excel and Sheets (a bare number shows as 4.8E+12). */
const barcodeCell = (u: ProductUnit) => (u.barcodes?.length ? `="${u.barcodes.join(' ')}"` : '')

/** One row per product, every number in its own column. Bigger units get "Unit 2 / Unit 2 size / Unit 2 price" columns. */
export function productRows(products: Product[]): string[][] {
  const sorted = [...products].sort((x, y) => x.name.localeCompare(y.name))
  const extra = Math.max(0, ...sorted.map((p) => p.units.length - 1))
  const header = ['Name', 'Category', 'Stock', 'Unit', 'Price', 'Cost', 'Barcode', 'SKU', 'Low stock at']
  for (let i = 2; i <= extra + 1; i++) header.push(`Unit ${i}`, `Unit ${i} size`, `Unit ${i} price`, `Unit ${i} barcode`)
  header.push('Expiry')
  const rows = [header]
  for (const p of sorted) {
    const row = [p.name, p.category, String(p.stock), p.baseUnit, pesoCell(p.units[0].price), p.cost ? pesoCell(p.cost) : '', barcodeCell(p.units[0]), p.sku ?? '', String(p.lowStock)]
    for (let i = 1; i <= extra; i++) {
      const u = p.units[i]
      row.push(u?.name ?? '', u ? String(u.factor) : '', u ? pesoCell(u.price) : '', u ? barcodeCell(u) : '')
    }
    row.push(p.expiry ?? '')
    rows.push(row)
  }
  return rows
}

export async function exportProductsCsv() {
  downloadCsv(`tindahan-products-${stamp()}.csv`, productRows(await db.products.filter((p) => !p.archived).toArray()))
}

/** The columns an import file can have, with one example, for people starting from an empty sheet. */
export function exportImportTemplate() {
  downloadCsv('tindahan-products-template.csv', [
    ['Name', 'Category', 'Stock', 'Unit', 'Price', 'Cost', 'Barcode', 'SKU', 'Low stock at', 'Unit 2', 'Unit 2 size', 'Unit 2 price', 'Expiry'],
    ['Instant coffee 3-in-1', 'Drinks', '48', 'sachet', '12', '9.50', '', 'COF-01', '10', 'pack', '10', '110', ''],
  ])
}

/* ---------------- Import products ---------------- */

export interface ImportPlan {
  create: Product[]
  update: { before: Product; after: Product }[]
  stock: Map<string, number> // counted stock in the file, by product id
  skipped: { row: number; name: string; reason: 'name' | 'price' | 'duplicate' | 'ambiguous' }[]
  badDates: { row: number; name: string }[] // imported, but without the expiry date
}

const headerKey = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '')
const ALIASES: Record<string, string[]> = {
  name: ['name', 'product', 'productname', 'item', 'itemname', 'description'],
  category: ['category', 'group', 'department'],
  stock: ['stock', 'qty', 'quantity', 'instock', 'onhand'],
  unit: ['unit', 'baseunit', 'uom'],
  price: ['price', 'sellingprice', 'srp', 'retailprice'],
  cost: ['cost', 'unitcost', 'buyingprice', 'costprice'],
  barcode: ['barcode', 'barcodes', 'upc', 'ean'],
  sku: ['sku', 'code', 'itemcode'],
  low: ['lowstockat', 'lowstock', 'reorderpoint', 'reorderlevel', 'minstock'],
  expiry: ['expiry', 'expirydate', 'expiration'],
}

/** ="480…" (our own export), '480… or plain digits, several separated by spaces. */
const readCodes = (v: string) => v.replace(/[="']/g, ' ').split(/[\s;,]+/).filter(looksLikeBarcode).map(normalizeBarcode)

/** Reads 2026-12-31 and what Excel turns it into: 12/31/2026, or 31/12/2026 when `dayFirst`. */
const readDate = (v: string, dayFirst: boolean): string | undefined => {
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(v)
  const local = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(v)
  const [y, m, d] = iso ? iso.slice(1).map(Number) : local ? [Number(local[3]) + (local[3].length === 2 ? 2000 : 0), Number(local[dayFirst ? 2 : 1]), Number(local[dayFirst ? 1 : 2])] : [0, 0, 0]
  const date = new Date(y, m - 1, d)
  return y && date.getMonth() === m - 1 && date.getDate() === d ? dayKey(date.getTime()) : undefined
}

const readNumber = (v: string) => {
  const n = parseFloat(v.replace(/^(-?\d+),(\d{1,2})$/, '$1.$2').replace(/[^0-9.-]/g, ''))
  return Number.isFinite(n) ? n : undefined
}

/**
 * Works out what an import would do, without changing anything. A row matches a product the store has by
 * barcode, then SKU, then name. Only filled-in cells change it, so a sheet with just names and prices is fine.
 */
export function planImport(text: string, products: Product[]): ImportPlan {
  const [header = [], ...rows] = parseCsv(text)
  const keys = header.map(headerKey)
  const col = (field: string) => keys.findIndex((k) => ALIASES[field].includes(k))
  const cols = Object.fromEntries(Object.keys(ALIASES).map((f) => [f, col(f)]))
  if (cols.name < 0) throw new Error('No Name column')
  const plan: ImportPlan = { create: [], update: [], stock: new Map(), skipped: [], badDates: [] }

  const active = products.filter((p) => !p.archived)
  const byCode = new Map(active.flatMap((p) => p.units.flatMap((u) => (u.barcodes ?? []).map((b) => [b, p] as const))))
  const bySku = new Map(active.filter((p) => p.sku).map((p) => [p.sku!.toLowerCase(), p]))
  const byName = new Map<string, Product[]>()
  for (const p of active) byName.set(p.name.trim().toLowerCase(), [...(byName.get(p.name.trim().toLowerCase()) ?? []), p])
  // One date like 31/12/2026 shows that the whole column is day first.
  const dayFirst = cols.expiry >= 0 && rows.some((r) => Number(/^(\d{1,2})[-/.]\d{1,2}[-/.]\d{2,4}$/.exec((r[cols.expiry] ?? '').trim())?.[1]) > 12)
  const seen = new Set<string>()
  const usedCodes = new Set(byCode.keys())

  rows.forEach((r, n) => {
    const get = (f: string) => (cols[f] >= 0 ? (r[cols[f]] ?? '').trim() : '')
    const name = get('name').replace(/^'(?=[=+\-@])/, '')
    const skip = (reason: ImportPlan['skipped'][number]['reason']) => plan.skipped.push({ row: n + 2, name, reason })
    if (!name) return skip('name')
    const codes = readCodes(get('barcode'))
    const sku = get('sku')
    const byId = codes.map((c) => byCode.get(c)).find(Boolean) ?? (sku ? bySku.get(sku.toLowerCase()) : undefined)
    const sameName = byName.get(name.toLowerCase()) ?? []
    if (!byId && sameName.length > 1) return skip('ambiguous') // can't tell which one the row means
    const match = byId ?? sameName[0]
    const key = match?.id ?? name.toLowerCase()
    if (seen.has(key)) return skip('duplicate')
    const price = toCentavos(get('price'))
    if (!match && price <= 0) return skip('price')
    seen.add(key)

    const base = match?.units[0]
    const unitName = get('unit') || match?.baseUnit || 'piece'
    /** Codes not used by another product, added to the unit's own. */
    const claim = (own: string[] = [], add: string[]) => {
      const free = add.filter((c) => !usedCodes.has(c))
      free.forEach((c) => usedCodes.add(c))
      const all = [...new Set([...own, ...free])]
      return all.length ? all : undefined
    }
    const units: ProductUnit[] = [{ id: base?.id ?? uid(), name: unitName, factor: 1, price: price || base?.price || 0, barcodes: claim(base?.barcodes, codes) }, ...(match?.units.slice(1) ?? [])]
    for (let i = 2; keys.includes(`unit${i}`); i++) {
      const at = (suffix: string) => (r[keys.indexOf(`unit${i}${suffix}`)] ?? '').trim()
      const unit = at('')
      const factor = Math.round(readNumber(at('size')) ?? 0)
      if (!unit || factor <= 1) continue
      const old = units.findIndex((u, x) => x > 0 && u.name.toLowerCase() === unit.toLowerCase())
      const row: ProductUnit = { id: units[old]?.id ?? uid(), name: unit, factor, price: toCentavos(at('price')) || units[old]?.price || 0, barcodes: claim(units[old]?.barcodes, readCodes(at('barcode'))) }
      if (old > 0) units[old] = row
      else units.push(row)
    }

    const t = now()
    const low = readNumber(get('low'))
    const expiry = readDate(get('expiry'), dayFirst)
    if (get('expiry') && !expiry) plan.badDates.push({ row: n + 2, name })
    const stock = get('stock') ? readNumber(get('stock')) : undefined
    const after: Product = {
      ...(match ?? { id: uid(), stock: 0, cost: 0, lowStock: 5, category: '', favorite: false, archived: false, createdAt: t }),
      name, baseUnit: unitName, units,
      category: get('category') || match?.category || '',
      sku: sku || match?.sku,
      cost: toCentavos(get('cost')) || match?.cost || 0,
      lowStock: low === undefined ? match?.lowStock ?? 5 : Math.max(0, low),
      expiry: expiry ?? match?.expiry,
      weighed: match?.weighed || (stock !== undefined && !Number.isInteger(stock)) || undefined,
      updatedAt: t,
    }
    if (stock !== undefined) plan.stock.set(after.id, roundQty(stock))
    if (match) plan.update.push({ before: match, after })
    else plan.create.push(after)
  })
  return plan
}

/** Apply an import. New products always get the file's stock; existing ones only when `setStock` is on. */
export async function applyImport(plan: ImportPlan, setStock: boolean): Promise<Undo> {
  const tables = [db.products, db.stockMoves, db.counts]
  const moves: StockMove[] = []
  await db.transaction('rw', tables, async () => {
    const t = now()
    const put = async (p: Product, stockNow: number) => {
      const counted = plan.stock.get(p.id)
      const diff = counted === undefined ? 0 : roundQty(counted - stockNow)
      await db.products.put({ ...p, stock: roundQty(stockNow + diff), notStocked: diff ? undefined : p.notStocked })
      await shiftOpenCounts(p.id, diff)
      if (diff) moves.push({ id: uid(), productId: p.id, type: 'adjust', qty: diff, note: 'import', createdAt: t, updatedAt: t })
    }
    for (const p of plan.create) await put(p, 0)
    for (const { after } of plan.update) {
      const live = await db.products.get(after.id)
      if (!live) continue
      if (setStock) await put(after, live.stock)
      else await db.products.put({ ...after, stock: live.stock, notStocked: live.notStocked })
    }
    await db.stockMoves.bulkAdd(moves)
  })
  return () => db.transaction('rw', tables, async () => {
    await reverseMoves(moves.map((m) => m.id))
    for (const m of moves) await shiftOpenCounts(m.productId, -m.qty)
    await db.products.bulkDelete(plan.create.map((p) => p.id))
    for (const { before } of plan.update) {
      const live = await db.products.get(before.id)
      if (live) await db.products.put({ ...before, stock: live.stock })
    }
  })
}
