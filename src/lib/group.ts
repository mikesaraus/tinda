/** Rows by key, in the order the keys first appear. (Map.groupBy is missing on older phones.) */
export function groupBy<T>(rows: T[], keyOf: (row: T) => string) {
  const map = new Map<string, T[]>()
  for (const r of rows) {
    const key = keyOf(r)
    const list = map.get(key)
    if (list) list.push(r)
    else map.set(key, [r])
  }
  return map
}
