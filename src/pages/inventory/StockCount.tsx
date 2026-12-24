import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Check, ClipboardList, ScanBarcode, Search, Trash2 } from 'lucide-react'
import { db, type Product, type StockCount as Count } from '../../lib/db'
import { SCAN_GAP, findBarcode, looksLikeBarcode } from '../../lib/barcode'
import { discardCount, finishCount, setCountLine, startCount } from '../../lib/inventory'
import { peso } from '../../lib/money'
import { cleanQty, fmtQty, parseQty, roundQty } from '../../lib/qty'
import { useSettings } from '../../lib/settings'
import { matchesSearch } from '../../lib/stock'
import { useToast } from '../../lib/toast'
import { useShowMore } from '../../lib/useShowMore'
import { BarcodeScanner } from '../../components/BarcodeScanner'
import { ActionBar, AmountPad, Badge, Button, Card, Choice, Empty, Field, Modal, Page, PinGate, ProductImage, SearchInput, ShowMore, inputClass } from '../../components/ui'

export default function StockCount() {
  const { unlocked, unlock } = useSettings()
  return <PinGate unlocked={unlocked} onUnlock={unlock}><CountBody /></PinGate>
}

/** Count the whole store (or one category). It is saved as you go, so it can take days, and selling can continue. */
function CountBody() {
  const { t } = useTranslation()
  const open = useLiveQuery(async () => (await db.counts.where('status').equals('open').first()) ?? null, [])
  if (open === undefined) return <Page title={t('count.title')}><p>…</p></Page>
  return open ? <Counting key={open.id} count={open} /> : <Start />
}

function Start() {
  const { t } = useTranslation()
  const [category, setCategory] = useState('')
  const products = useLiveQuery(() => db.products.filter((p) => !p.archived).toArray(), []) ?? []
  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))].sort()
  const past = useLiveQuery(() => db.counts.where('status').equals('done').reverse().sortBy('createdAt'), []) ?? []
  return (
    <Page title={t('count.title')}>
      <Card className="mb-3">
        <p className="mb-4 text-lg">{t('count.intro')}</p>
        {categories.length > 0 && (
          <Field label={t('count.what')}>
            <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">{t('count.everything')}</option>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        )}
        <Button className="w-full text-xl" disabled={!products.length} onClick={() => startCount(category)}><ClipboardList className="size-6" aria-hidden /> {t('count.start')}</Button>
      </Card>
      {past.length > 0 && (
        <Card title={t('count.past')}>
          <ul className="divide-y divide-line">
            {past.slice(0, 20).map((c) => (
              <li key={c.id} className="flex justify-between gap-3 py-2">
                <span>{new Date(c.finishedAt ?? c.updatedAt).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })}<span className="block text-sm text-muted">{c.category || t('count.everything')}</span></span>
                <span className="text-right">{t('count.counted', { count: Object.keys(c.lines).length })}<span className="block text-sm text-muted">{t('count.differences', { count: Object.values(c.lines).filter((l) => l.counted !== l.expected).length })}</span></span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </Page>
  )
}

function Counting({ count }: { count: Count }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [show, setShow] = useState<'todo' | 'done'>('todo')
  const [picked, setPicked] = useState<Product | null>(null)
  const [scanning, setScanning] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const products = useLiveQuery(() => db.products.filter((p) => !p.archived && (!count.category || p.category === count.category)).toArray(), [count.category])
  const q = search.trim().toLowerCase()
  const all = useMemo(() => (products ?? []).sort((a, b) => a.name.localeCompare(b.name)), [products])
  const done = all.filter((p) => count.lines[p.id])
  const list = all.filter((p) => matchesSearch(p, q) && (q ? true : show === 'done' ? !!count.lines[p.id] : !count.lines[p.id]))
  const { limit, more, left } = useShowMore(list.length, `${q}|${show}`)
  const diffOf = (p: Product) => roundQty(count.lines[p.id].counted - count.lines[p.id].expected)
  const different = done.filter((p) => diffOf(p) !== 0)

  const onCode = (code: string) => {
    setScanning(false)
    const hit = findBarcode(all, code)
    if (hit) setPicked(hit.product)
    else toast(t('count.unknown', { code }))
  }
  // A USB scanner opens the scanned product, as on Sell.
  const latest = useRef(onCode)
  useEffect(() => { latest.current = onCode })
  useEffect(() => {
    let buffer = ''
    let last = 0
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]') || (e.target as HTMLElement).closest?.('input, textarea, select')) return
      if (e.timeStamp - last > SCAN_GAP) buffer = ''
      last = e.timeStamp
      if (e.key === 'Enter') { if (looksLikeBarcode(buffer)) { e.preventDefault(); latest.current(buffer) } buffer = '' }
      else if (/^\d$/.test(e.key)) buffer += e.key
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <Page title={count.category ? `${t('count.title')}: ${count.category}` : t('count.title')} wide>
      <div className="mb-3">
        <div className="mb-1 flex justify-between font-bold"><span>{t('count.progress', { done: done.length, total: all.length })}</span>{different.length > 0 && <span className="text-muted">{t('count.differences', { count: different.length })}</span>}</div>
        <div className="h-3 overflow-hidden rounded-full bg-sunken"><div className="h-full bg-chart transition-[width]" style={{ width: `${all.length ? (done.length / all.length) * 100 : 0}%` }} /></div>
      </div>
      <div className="mb-3 flex gap-2">
        <SearchInput icon={Search} placeholder={t('products.search')} aria-label={t('products.search')} value={search} onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && looksLikeBarcode(search)) { onCode(search.trim()); setSearch('') } }} />
        <Button variant="secondary" className="shrink-0" onClick={() => setScanning(true)}><ScanBarcode className="size-6" aria-hidden /> {t('scan.scan')}</Button>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-2 lg:max-w-xl">
        <Choice on={show === 'todo'} onClick={() => setShow('todo')}>{t('count.todo')} ({all.length - done.length})</Choice>
        <Choice on={show === 'done'} onClick={() => setShow('done')}>{t('count.done')} ({done.length})</Choice>
      </div>
      <ul className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
        {list.slice(0, limit).map((p) => {
          const line = count.lines[p.id]
          return (
            <li key={p.id} className="min-w-0">
              <button onClick={() => setPicked(p)} className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface p-2 pr-4 text-left hover:border-brand active:bg-sunken">
                <ProductImage photo={p.photo} name={p.name} className="!w-14 shrink-0" />
                <span className="min-w-0 flex-1 truncate text-lg font-bold">{p.name}</span>
                {/* The recorded stock is shown only after counting, so nobody just copies it. */}
                {line && <span className="text-right"><b className="text-lg tabular-nums">{fmtQty(line.counted)}</b> {diffOf(p) !== 0 && <Badge tone={diffOf(p) < 0 ? 'bad' : 'info'}>{diffOf(p) > 0 ? '+' : '−'}{fmtQty(Math.abs(diffOf(p)))}</Badge>}</span>}
              </button>
            </li>
          )
        })}
      </ul>
      <ShowMore more={more} left={left} />
      {products && list.length === 0 && <Empty icon={ClipboardList}>{q ? t('sell.noMatch') : show === 'todo' ? t('count.allDone') : t('count.noneYet')}</Empty>}

      <ActionBar>
        <Button variant="secondary" onClick={async () => toast(t('count.discarded'), await discardCount(count.id))}><Trash2 className="size-5" aria-hidden /> {t('count.discard')}</Button>
        <Button className="flex-1 text-xl" disabled={!done.length} onClick={() => setReviewing(true)}><Check className="size-6" aria-hidden /> {t('count.finish')}</Button>
      </ActionBar>

      {picked && <CountPad product={picked} current={count.lines[picked.id]?.counted} onClose={() => setPicked(null)} onSave={async (n) => { await setCountLine(count.id, picked.id, n); setPicked(null); setSearch('') }} />}
      {scanning && <BarcodeScanner onCode={onCode} onClose={() => setScanning(false)} />}
      {reviewing && (
        <Modal open onClose={() => setReviewing(false)} title={t('count.review')}>
          <p className="mb-3 text-lg">{different.length ? t('count.reviewHint', { count: different.length }) : t('count.noDifferences')}</p>
          {different.length > 0 && (
            <>
              <ul className="mb-3 max-h-80 divide-y divide-line overflow-y-auto border-y border-line">
                {different.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0"><b className="block break-words">{p.name}</b><span className="text-sm text-muted">{t('count.line', { expected: fmtQty(count.lines[p.id].expected), counted: fmtQty(count.lines[p.id].counted) })}</span></span>
                    <Badge tone={diffOf(p) < 0 ? 'bad' : 'info'}>{diffOf(p) > 0 ? '+' : '−'}{fmtQty(Math.abs(diffOf(p)))}</Badge>
                  </li>
                ))}
              </ul>
              <p className="mb-3 flex justify-between text-lg font-bold"><span>{t('count.value')}</span><span>{peso(different.reduce((s, p) => s + Math.round(diffOf(p) * p.cost), 0))}</span></p>
            </>
          )}
          {done.length < all.length && <p className="mb-3 text-muted">{t('count.notCounted', { count: all.length - done.length })}</p>}
          <Button className="w-full text-xl" onClick={async () => { const { undo } = await finishCount(count.id); toast(t('count.saved'), undo) }}><Check className="size-6" aria-hidden /> {t('count.apply')}</Button>
        </Modal>
      )}
    </Page>
  )
}

function CountPad({ product, current, onClose, onSave }: { product: Product; current?: number; onClose: () => void; onSave: (n: number | undefined) => void }) {
  const { t } = useTranslation()
  const [value, setValue] = useState('')
  const decimals = !!product.weighed
  return (
    <Modal open onClose={onClose} title={product.name}>
      <p className="mb-2 text-lg">{t('products.countHint', { unit: product.baseUnit })}</p>
      <div className="mb-3 rounded-xl bg-sunken p-3 text-center text-5xl font-bold">{value || (current === undefined ? '0' : fmtQty(current))} <span className="text-2xl">{product.baseUnit}</span></div>
      <AmountPad allowDecimal={decimals} places={3} value={value} onChange={(v) => setValue(cleanQty(v, decimals))} />
      <div className="mt-3 flex gap-2">
        {current !== undefined && <Button variant="secondary" onClick={() => onSave(undefined)}>{t('count.clear')}</Button>}
        <Button className="flex-1 text-xl" disabled={value === ''} onClick={() => onSave(parseQty(value, decimals))}><Check className="size-6" aria-hidden /> {t('common.save')}</Button>
      </div>
    </Modal>
  )
}
