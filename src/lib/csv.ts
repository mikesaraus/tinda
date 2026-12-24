/** Byte-order mark: tells Excel the file is UTF-8, so accented letters and the peso sign show correctly. */
const BOM = '\uFEFF'

/** A cell starting with = + - @ runs as a formula in Excel. Names typed by people get a leading ' so they stay text. */
const safe = (v: string) => (/^[=+\-@]/.test(v) && !/^-?[\d.]+$/.test(v) && !/^="\d[\d ]*"$/.test(v) ? `'${v}` : v)

const cell = (v: unknown) => `"${safe(String(v ?? '')).replace(/"/g, '""')}"`

export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(cell).join(',')).join('\n')

export function download(filename: string, content: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export const downloadCsv = (filename: string, rows: unknown[][]) => download(filename, BOM + toCsv(rows), 'text/csv')

/** Reads CSV with quotes, commas or semicolons, and Windows or Mac line ends. Blank lines are skipped. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '')
  const firstLine = src.slice(0, src.search(/[\r\n]|$/))
  const sep = !firstLine.includes(',') && firstLine.includes(';') ? ';' : firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ','
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c !== '"') value += c
      else if (src[i + 1] === '"') { value += '"'; i++ }
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === sep) { row.push(value); value = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(value); rows.push(row); row = []; value = ''
    } else value += c
  }
  row.push(value)
  rows.push(row)
  return rows.filter((r) => r.some((v) => v.trim()))
}
