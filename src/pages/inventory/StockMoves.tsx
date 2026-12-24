import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Download, History } from 'lucide-react'
import { db, type StockMove, type StockMoveType } from '../../lib/db'
import { downloadCsv } from '../../lib/csv'
import { dayKey } from '../../lib/money'
import { fmtQty } from '../../lib/qty'
import { useSettings } from '../../lib/settings'
import { isMoveNote, stockLabel, withBalance } from '../../lib/stock'
import { useShowMore } from '../../lib/useShowMore'
import { Badge, Button, Card, Choice, Empty, Page, PinGate, ShowMore } from '../../components/ui'

const FILTERS: Record<string, StockMoveType[]> = { all: [], in: ['restock', 'return', 'void'], sold: ['sale'], out: ['out'], count: ['adjust'] }
type Filter = 'all' | 'in' | 'sold' | 'out' | 'count'

export default function StockMoves() {
  const { unlocked, unlock } = useSettings()
  return <PinGate unlocked={unlocked} onUnlock={unlock}><MovesBody /></PinGate>
}

/** Every stock change, newest first. For one product (?product=) it is a stock card, with the stock left after each change. */
function MovesBody() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const productId = params.get('product') ?? ''
  const [filter, setFilter] = useState<Filter>('all')
  const { limit, more } = useShowMore(Infinity, `${productId}|${filter}`, 100)
  const types = FILTERS[filter]

  const data = useLiveQuery(async () => {
    const matches = (m: StockMove) => !types.length || types.includes(m.type)
    if (productId) {
      const product = await db.products.get(productId)
      const moves = (await db.stockMoves.where('productId').equals(productId).sortBy('createdAt')).reverse()
      const rows = withBalance(moves, product?.stock ?? 0).filter((r) => matches(r.move)).map((r) => ({ ...r, name: product?.name ?? '' }))
      return { product, rows: rows as { move: StockMove; balance?: number; name: string }[] }
    }
    const moves = await db.stockMoves.orderBy('createdAt').reverse().filter(matches).limit(limit + 1).toArray()
    const products = await db.products.bulkGet(moves.map((m) => m.productId))
    return { product: undefined, rows: moves.map((move, i) => ({ move, balance: undefined as number | undefined, name: products[i]?.name ?? t('stock.deleted') })) }
  }, [productId, filter, limit])

  const describe = (m: StockMove) => (m.type === 'out' && m.reason ? t(`stock.reason.${m.reason}`) : t(`stock.move.${m.type}`))
  const noteOf = (m: StockMove) => (m.type !== 'adjust' || !m.note ? m.note ?? '' : isMoveNote(m.note) ? t(`stock.note.${m.note}`) : m.note === 'Count' ? '' : m.note)
  const exportCsv = async () => {
    const names = new Map((await db.products.toArray()).map((p) => [p.id, p]))
    const moves = productId ? await db.stockMoves.where('productId').equals(productId).sortBy('createdAt') : await db.stockMoves.orderBy('createdAt').toArray()
    downloadCsv(`tindahan-stock-${dayKey(Date.now())}.csv`, [['Date', 'Product', 'Change', 'Unit', 'Type', 'Note', 'Unit cost'],
      ...moves.map((m) => [new Date(m.createdAt).toLocaleString(), names.get(m.productId)?.name ?? '', m.qty, names.get(m.productId)?.baseUnit ?? '', describe(m), noteOf(m), m.unitCost ? m.unitCost / 100 : ''])])
  }

  return (
    <Page title={data?.product ? data.product.name : t('stock.history')} wide right={<Button variant="secondary" className="!px-4" onClick={exportCsv}><Download className="size-5" aria-hidden /> {t('stock.export')}</Button>}>
      {data?.product && <Card className="mb-3"><div className="font-bold text-muted">{t('products.stockNow')}</div><div className="text-3xl font-bold">{stockLabel(data.product)}</div></Card>}
      <div className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {(Object.keys(FILTERS) as Filter[]).map((f) => <Choice key={f} on={filter === f} onClick={() => setFilter(f)}>{t(`stock.filter.${f}`)}</Choice>)}
      </div>
      {data && data.rows.length > 0 && (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {data.rows.slice(0, limit).map(({ move: m, balance, name }) => (
            <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                {!productId && <div className="truncate font-bold">{name}</div>}
                <div className="flex flex-wrap items-center gap-x-2 text-muted">
                  <Badge tone={m.type === 'out' ? 'bad' : m.type === 'restock' ? 'good' : m.type === 'adjust' ? 'info' : 'plain'}>{describe(m)}</Badge>
                  <span className="text-sm">{new Date(m.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                  {noteOf(m) && <span className="text-sm">{noteOf(m)}</span>}
                </div>
              </div>
              <div className="text-right tabular-nums">
                <div className={`text-lg font-bold ${m.qty > 0 ? 'text-brand-ink' : ''}`}>{m.qty > 0 ? '+' : '−'}{fmtQty(Math.abs(m.qty))}</div>
                {balance !== undefined && <div className="text-sm text-muted">{t('stock.balance', { qty: fmtQty(balance) })}</div>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && data.rows.length > limit && <ShowMore more={more} left={100} />}
      {data?.rows.length === 0 && <Empty icon={History}>{t('stock.noMoves')}</Empty>}
    </Page>
  )
}
