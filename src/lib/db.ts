import Dexie, { type EntityTable } from 'dexie'

/** All money is stored as integer centavos to avoid rounding errors. */
export type Centavos = number

export interface ProductUnit {
  id: string
  name: string // e.g. "piece", "pack", "case"
  factor: number // how many base units are in this unit (base unit = 1)
  price: Centavos
  barcodes?: string[] // EAN/UPC codes printed on this unit (a pack has its own code), normalized by normalizeBarcode
}

export interface Product {
  id: string
  name: string
  sku?: string // the store's own item code (optional)
  category: string
  photo?: string // small JPEG data URL
  baseUnit: string // smallest unit stock is counted in, e.g. "piece"
  units: ProductUnit[] // units[0] is always the base unit (factor 1)
  stock: number // in base units
  cost: Centavos // cost per base unit (latest restock)
  lowStock: number // warn at or below this stock (base units)
  expiry?: string // 'YYYY-MM-DD', soonest expiry date of what is on the shelf (optional)
  favorite: boolean
  archived: boolean
  weighed?: boolean // sold by weight or measure (kilo, liter): quantities can have decimals
  supplierId?: string // who it is usually bought from, used to group reorders
  notStocked?: boolean // added from the starter list and never stocked yet (not counted as running low)
  createdAt: number
  updatedAt: number
}

export interface SaleItem {
  productId: string | null // null for "Other amount"
  name: string
  unitName: string
  factor: number
  qty: number
  price: Centavos // per unit sold
  cost: Centavos // per unit sold (cost per base × factor), for profit
  amount?: Centavos // exact line total when it was sold by amount ("₱50 of rice"); otherwise price × qty
}

/** A discount on a whole order. `value` is a percent (20) or centavos. */
export interface Discount {
  type: 'percent' | 'amount'
  value: number
  label?: string // e.g. "Senior / PWD"
}

/** A line in a cart: a sale item plus a key that is stable while the cart is edited. */
export type CartLine = SaleItem & { key: string }

/** A cart that has not been paid yet. Simple and Advanced use one; Expert keeps several open (e.g. dine-in tables). */
export interface OpenOrder {
  id: string
  label: string // "Order 1", or a name the owner typed ("Table 2", "Juan")
  items: CartLine[]
  discount?: Discount
  createdAt: number
  updatedAt: number
}

export type PaymentMethod = 'cash' | 'gcash' | 'card' | 'utang'

export interface PaymentPart { method: PaymentMethod; amount: Centavos }

export interface Sale {
  id: string
  no?: number // receipt number: 1, 2, 3… (older sales have none)
  items: SaleItem[]
  total: Centavos // what the customer pays, after the discount
  discount?: Centavos
  discountLabel?: string
  tax?: Centavos // VAT already included in the total
  taxRate?: number // percent, as it was when sold
  profit: Centavos
  payment: PaymentMethod
  parts?: PaymentPart[] // only when split between methods; adds up to the total
  staffId?: string
  staffName?: string
  cashReceived?: Centavos
  customerId?: string
  voided: boolean
  createdAt: number
  updatedAt: number
}

/** `line` = which line of the sale it was, `amount` = the line's price before any order discount. */
export type RefundItem = SaleItem & { line: number }

/** Items a customer brought back from a sale. The sale itself is not changed. */
export interface Refund {
  id: string
  saleId: string
  items: RefundItem[] // qty = how many came back
  amount: Centavos // money given back
  method: PaymentMethod // 'utang' = taken off what they owe
  restocked: boolean // false = damaged, not put back on the shelf
  staffName?: string
  createdAt: number
  updatedAt: number
}

export type StockMoveType = 'sale' | 'restock' | 'adjust' | 'void' | 'return' | 'out'

/** Why stock went out without a sale. */
export type OutReason = 'damaged' | 'expired' | 'lost' | 'used' | 'supplier'
export const OUT_REASONS: OutReason[] = ['damaged', 'expired', 'lost', 'used', 'supplier']

export interface StockMove {
  id: string
  productId: string
  type: StockMoveType
  qty: number // base units, negative = out
  unitCost?: Centavos // per base unit, for restocks and stock taken out
  reason?: OutReason // for 'out'
  supplierId?: string // for restocks
  note?: string // typed by the owner, or a MOVE_NOTES key for the app's own
  refId?: string // sale, refund, purchase order or stock count id
  first?: true // this sale or stock out cleared the product's "not stocked yet", so Undo puts that back
  createdAt: number
  updatedAt: number
}

export interface Customer {
  id: string
  name: string
  phone: string
  balance: Centavos // positive = they owe the store
  archived?: boolean // removed from lists (history kept, can be restored)
  createdAt: number
  updatedAt: number
}

export interface UtangEntry {
  id: string
  customerId: string
  type: 'charge' | 'payment' | 'return' // return = items brought back, taken off the balance (no cash came in)
  amount: Centavos
  saleId?: string
  refundId?: string // for 'return'
  note?: string
  createdAt: number
  updatedAt: number
}

export interface Expense {
  id: string
  type: 'expense' | 'owner_take' | 'stock' // stock = goods bought with drawer cash (already counted as cost when sold)
  amount: Centavos
  note: string
  createdAt: number
  updatedAt: number
}

/** One row per store day: the cash counted in the drawer before the first sale. */
export interface CashDay {
  id: string
  date: string // 'YYYY-MM-DD' (local)
  openingCash: Centavos
  countedCash?: Centavos // counted at the end of the day, to compare with what should be there
  createdAt: number
  updatedAt: number
}

export interface Supplier {
  id: string
  name: string
  phone: string
  note: string
  archived?: boolean
  createdAt: number
  updatedAt: number
}

export interface PurchaseItem {
  productId: string
  name: string
  unitId: string
  unitName: string
  factor: number
  qty: number // ordered, in this unit
  received: number // so far, in this unit
  cost: Centavos // per unit, 0 = unknown
}

/** draft → ordered → received. An order can be received in several deliveries. */
export type PurchaseStatus = 'draft' | 'ordered' | 'received' | 'cancelled'

export interface PurchaseOrder {
  id: string
  no: number
  supplierId?: string
  supplierName: string
  status: PurchaseStatus
  items: PurchaseItem[]
  note: string
  orderedAt?: number
  receivedAt?: number
  createdAt: number
  updatedAt: number
}

/** One product in a stock count. `expected` is the recorded stock when it was counted, so sales made meanwhile stay correct. */
export interface CountLine { counted: number; expected: number }

export interface StockCount {
  id: string
  status: 'open' | 'done'
  category: string // '' = all products
  lines: Record<string, CountLine> // by product id
  finishedAt?: number
  createdAt: number
  updatedAt: number
}

export interface Staff {
  id: string
  name: string
  pin: string // empty = no PIN
  archived?: boolean
  createdAt: number
  updatedAt: number
}

export const db = new Dexie('tindahan-pos') as Dexie & {
  products: EntityTable<Product, 'id'>
  sales: EntityTable<Sale, 'id'>
  stockMoves: EntityTable<StockMove, 'id'>
  customers: EntityTable<Customer, 'id'>
  utang: EntityTable<UtangEntry, 'id'>
  expenses: EntityTable<Expense, 'id'>
  cashDays: EntityTable<CashDay, 'id'>
  openOrders: EntityTable<OpenOrder, 'id'>
  refunds: EntityTable<Refund, 'id'>
  suppliers: EntityTable<Supplier, 'id'>
  purchases: EntityTable<PurchaseOrder, 'id'>
  counts: EntityTable<StockCount, 'id'>
  staff: EntityTable<Staff, 'id'>
}

// UUID ids + updatedAt on every row so cloud sync can be added later.
db.version(1).stores({
  products: 'id, name, category, archived, updatedAt',
  sales: 'id, createdAt, customerId, updatedAt',
  stockMoves: 'id, productId, createdAt, updatedAt',
  customers: 'id, name, updatedAt',
  utang: 'id, customerId, createdAt, updatedAt',
  expenses: 'id, createdAt, updatedAt',
})

// v2: opening cash per day.
db.version(2).stores({
  cashDays: 'id, date, updatedAt',
})

// v3: unpaid carts are saved, so they survive closing the app (several at once in Expert mode).
db.version(3).stores({
  openOrders: 'id, createdAt, updatedAt',
})

// v4: returns, suppliers, purchase orders, stock counts and staff. Nothing existing changes shape.
db.version(4).stores({
  refunds: 'id, saleId, createdAt, updatedAt',
  suppliers: 'id, name, updatedAt',
  purchases: 'id, status, supplierId, createdAt, updatedAt',
  counts: 'id, status, createdAt, updatedAt',
  staff: 'id, name, updatedAt',
})

export const uid = () => crypto.randomUUID()
export const now = () => Date.now()

export const ALL_TABLES = ['products', 'sales', 'stockMoves', 'customers', 'utang', 'expenses', 'cashDays', 'openOrders', 'refunds', 'suppliers', 'purchases', 'counts', 'staff'] as const
