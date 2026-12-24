import type { Product, ProductUnit } from './db'

/** Digits only; a 12-digit UPC-A becomes the same 13-digit EAN-13 (leading 0), so either form matches. */
export function normalizeBarcode(raw: string) {
  const d = raw.replace(/\D/g, '')
  return d.length === 12 ? `0${d}` : d
}

/**
 * Digits further apart than this (ms, by the keys' own `timeStamp`) are not one scan. Generous on purpose: on a busy
 * phone the keys arrive unevenly, and cutting a scan short would leave a wrong code that still looks like a barcode.
 */
export const SCAN_GAP = 300

/** Retail barcodes are 8 (EAN-8), 12 (UPC-A), 13 (EAN-13) or 14 (case) digits. Short codes are allowed for store labels. */
export const looksLikeBarcode = (raw: string) => /^\d{6,14}$/.test(raw.trim())

export interface BarcodeHit { product: Product; unit: ProductUnit }

/** The product unit that has this barcode. Removed products are ignored. */
export function findBarcode(products: Product[], raw: string): BarcodeHit | undefined {
  const code = normalizeBarcode(raw)
  if (!code) return undefined
  for (const product of products) {
    if (product.archived) continue
    const unit = product.units.find((u) => u.barcodes?.includes(code))
    if (unit) return { product, unit }
  }
  return undefined
}
