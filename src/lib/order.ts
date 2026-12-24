import type { Centavos, Discount, PaymentMethod, PaymentPart, Sale, SaleItem } from './db'

/** What one line costs the customer, in whole centavos. */
export const lineTotal = (i: SaleItem): Centavos => i.amount ?? Math.round(i.price * i.qty)

/** What one line cost the store. */
export const lineCost = (i: SaleItem): Centavos => Math.round(i.cost * i.qty)

/** The items' total before any discount. */
export const cartTotal = (items: SaleItem[]): Centavos => items.reduce((s, i) => s + lineTotal(i), 0)

/** A discount never takes off more than the order is worth. */
export function discountAmount(subtotal: Centavos, d?: Discount): Centavos {
  if (!d) return 0
  const off = d.type === 'percent' ? Math.round((subtotal * d.value) / 100) : d.value
  return Math.min(subtotal, Math.max(0, off))
}

export const orderTotal = (o: { items: SaleItem[]; discount?: Discount }): Centavos => {
  const subtotal = cartTotal(o.items)
  return subtotal - discountAmount(subtotal, o.discount)
}

/** The VAT inside a VAT-inclusive total. */
export const includedTax = (total: Centavos, rate: number): Centavos => (rate > 0 ? Math.round((total * rate) / (100 + rate)) : 0)

/** How a sale was paid. One part, unless it was split. */
export const saleParts = (s: Sale): PaymentPart[] => s.parts ?? [{ method: s.payment, amount: s.total }]

export const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'gcash', 'card', 'utang']
