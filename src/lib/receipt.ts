import type { TFunction } from 'i18next'
import type { Sale } from './db'
import { peso } from './money'
import { cartTotal, lineTotal, saleParts } from './order'
import { fmtQty } from './qty'
import type { Settings } from './settings'

const OPEN_EVENT = 'open-receipt'
/** Show a sale's receipt over whatever page is open (the toast that offers it outlives the Sell page). */
export const openReceipt = (saleId: string) => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: saleId }))
export const onOpenReceipt = (show: (saleId: string) => void) => {
  const listen = (e: Event) => show((e as CustomEvent<string>).detail)
  window.addEventListener(OPEN_EVENT, listen)
  return () => window.removeEventListener(OPEN_EVENT, listen)
}

export const receiptNo = (n?: number) => (n ? `#${String(n).padStart(5, '0')}` : '')

/** Label and amount for each line under the items: discount, total, payments, change, VAT. */
export function receiptTotals(sale: Sale, t: TFunction): { label: string; amount: string; strong?: boolean }[] {
  const parts = saleParts(sale)
  const paidCash = parts.length === 1 && sale.payment === 'cash' && sale.cashReceived
  return [
    ...(sale.discount ? [{ label: t('sell.subtotal'), amount: peso(cartTotal(sale.items)) }, { label: sale.discountLabel || t('discount.title'), amount: `−${peso(sale.discount)}` }] : []),
    { label: t('sell.total'), amount: peso(sale.total), strong: true },
    ...(paidCash ? [{ label: t('pay.cash'), amount: peso(sale.cashReceived!) }, { label: t('receipt.change'), amount: peso(sale.cashReceived! - sale.total) }] : parts.map((p) => ({ label: t(`pay.${p.method}`), amount: peso(p.amount) }))),
    ...(sale.tax ? [{ label: t('receipt.vatable'), amount: peso(sale.total - sale.tax) }, { label: t('receipt.vat', { rate: sale.taxRate }), amount: peso(sale.tax) }] : []),
  ]
}

/** The receipt as plain text, for sending in a chat. */
export function receiptText(sale: Sale, settings: Settings, t: TFunction) {
  return [
    settings.storeName,
    [receiptNo(sale.no), new Date(sale.createdAt).toLocaleString()].filter(Boolean).join('  '),
    '',
    ...sale.items.map((i) => `${fmtQty(i.qty)} × ${i.name}  ${peso(lineTotal(i))}`),
    '',
    ...receiptTotals(sale, t).map((r) => `${r.label}: ${r.amount}`),
    '',
    ...(settings.receiptNote ? [settings.receiptNote] : []),
    t('receipt.notOfficial'),
  ].join('\n')
}
