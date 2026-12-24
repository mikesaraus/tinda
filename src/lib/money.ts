import type { Centavos } from './db'

const whole = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 0, maximumFractionDigits: 0 })
const cents = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** ₱1,234 or ₱12.50 (never ₱12.5) */
export const peso = (c: Centavos) => (c % 100 === 0 ? whole : cents).format(c / 100)

/** "12.50" -> 1250. Returns 0 for empty or invalid input. */
export const toCentavos = (s: string | number) => {
  // "1,250" is a thousand, but "12,50" (some keyboards and spreadsheets) is 12.50.
  const n = typeof s === 'number' ? s : parseFloat(s.trim().replace(/^(\D*\d+),(\d{1,2})$/, '$1.$2').replace(/[^0-9.]/g, ''))
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

export const toPesoString = (c: Centavos) => (c ? String(c / 100) : '')

/** Local 'YYYY-MM-DD' for a timestamp. */
export const dayKey = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
