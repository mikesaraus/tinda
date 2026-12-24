/** Quantities are whole numbers, except for weighed products, which keep 3 decimals (1 gram of a kilo). */
export const roundQty = (n: number) => Math.round(n * 1000) / 1000

/** "1,250" or "0.75" */
export const fmtQty = (n: number) => roundQty(n).toLocaleString('en-PH', { maximumFractionDigits: 3 })

/** "1.5" -> 1.5; whole numbers only unless `decimals`. Returns 0 for empty or invalid input. */
export const parseQty = (s: string, decimals = false) => {
  const n = parseFloat(s)
  if (!Number.isFinite(n) || n < 0) return 0
  return decimals ? roundQty(n) : Math.floor(n)
}

/** Keep only what can be part of a quantity while typing. */
export const cleanQty = (s: string, decimals = false) => {
  if (!decimals) return s.replace(/\D/g, '')
  const [whole, ...rest] = s.replace(/[^\d.]/g, '').split('.')
  return rest.length ? `${whole}.${rest.join('').slice(0, 3)}` : whole
}
