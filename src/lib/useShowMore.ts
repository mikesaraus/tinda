import { useCallback, useState } from 'react'

/** Shows a long list a part at a time, so a store with thousands of products stays fast. A new `resetKey` (search, filter) starts over. */
export function useShowMore(total: number, resetKey: string, step = 120) {
  const [state, setState] = useState({ key: resetKey, limit: step })
  const limit = state.key === resetKey ? state.limit : step
  const more = useCallback(() => setState({ key: resetKey, limit: limit + step }), [resetKey, limit, step])
  return { limit, more: limit < total ? more : undefined, left: Math.max(0, total - limit) }
}
