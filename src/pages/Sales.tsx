import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Check, Minus, Plus, ReceiptText, Search, Undo2, X } from 'lucide-react'
import { db, type PaymentMethod, type Refund, type Sale } from '../lib/db'
import { refundQuote, refundSale, returnable, unvoidSale, voidSale } from '../lib/actions'
import { peso } from '../lib/money'
import { saleParts } from '../lib/order'
import { fmtQty } from '../lib/qty'
import { receiptNo } from '../lib/receipt'
import { useSettings } from '../lib/settings'
import { useToast } from '../lib/toast'
import { groupBy } from '../lib/group'
import { useShowMore } from '../lib/useShowMore'
import { ReceiptModal } from '../components/Receipt'
import { Badge, Button, Card, CheckRow, Choice, Empty, Modal, Page, PinGate, SearchInput, ShowMore } from '../components/ui'

export default function Sales() {
  const { unlocked, unlock } = useSettings()
  return <PinGate unlocked={unlocked} onUnlock={unlock}><SalesBody /></PinGate>
}

/** Every sale, newest first: see its receipt, take items back, or cancel it. */
function SalesBody() {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState('')
  const q = search.trim().toLowerCase().replace(/^#0*/, '')
  const { limit, more } = useShowMore(Infinity, q, 60)

  const data = useLiveQuery(async () => {
    const customers = new Map((await db.customers.toArray()).map((c) => [c.id, c.name]))
    const matches = (s: Sale) => !q || String(s.no ?? '') === q || !!s.staffName?.toLowerCase().includes(q) || !!(s.customerId && customers.get(s.customerId)?.toLowerCase().includes(q)) || s.items.some((i) => i.name.toLowerCase().includes(q))
    const sales = await db.sales.orderBy('createdAt').reverse().filter(matches).limit(limit + 1).toArray()
    const refunds = groupBy(await db.refunds.where('saleId').anyOf(sales.map((s) => s.id)).toArray(), (r) => r.saleId)
    return { sales, refunds, customers }
  }, [q, limit])
  const open = data?.sales.find((s) => s.id === openId)
  const days = groupBy(data?.sales.slice(0, limit) ?? [], (s) => new Date(s.createdAt).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }))

  return (
    <Page title={t('nav.sales')} wide nav>
      <SearchInput icon={Search} className="mb-3" placeholder={t('sales.search')} aria-label={t('sales.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="grid gap-3">
        {[...days].map(([day, sales]) => (
          <Card key={day} title={day} className="!p-0 [&>div]:mb-0 [&>div]:p-4 [&>div]:pb-2">
            <ul className="divide-y divide-line">
              {sales.map((s) => {
                const refunded = (data?.refunds.get(s.id) ?? []).reduce((sum, r) => sum + r.amount, 0)
                return (
                  <li key={s.id}>
                    <button onClick={() => setOpenId(s.id)} className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left hover:bg-sunken active:bg-sunken">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <b>{receiptNo(s.no) || t('sales.sale')}</b>
                          <span className="text-muted">{new Date(s.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
                          <span className="text-muted">{saleParts(s).map((p) => t(`pay.${p.method}`)).join(' + ')}</span>
                          {s.customerId && <span className="text-muted">{data?.customers.get(s.customerId)}</span>}
                          {s.voided && <Badge tone="bad">{t('report.voided')}</Badge>}
                          {refunded > 0 && <Badge tone="warn">{t('sales.returnedBadge', { amount: peso(refunded) })}</Badge>}
                        </div>
                        <div className="truncate text-sm text-muted">{s.items.map((i) => `${fmtQty(i.qty)}× ${i.name}`).join(', ')}</div>
                      </div>
                      <b className={`text-lg tabular-nums ${s.voided ? 'text-muted line-through' : ''}`}>{peso(s.total)}</b>
                    </button>
                  </li>
                )
              })}
            </ul>
          </Card>
        ))}
      </div>
      {data && data.sales.length > limit && <ShowMore more={more} left={60} />}
      {data?.sales.length === 0 && <Empty icon={ReceiptText}>{q ? t('sales.noMatch') : t('report.noSales')}</Empty>}
      {open && <SaleModal sale={open} refunds={data?.refunds.get(open.id) ?? []} onClose={() => setOpenId('')} />}
    </Page>
  )
}

function SaleModal({ sale, refunds, onClose }: { sale: Sale; refunds: Refund[]; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [view, setView] = useState<'sale' | 'receipt' | 'return'>('sale')
  const canReturn = !sale.voided && returnable(sale, refunds).some((n) => n > 0)

  if (view === 'receipt') return <ReceiptModal saleId={sale.id} onClose={() => setView('sale')} />
  if (view === 'return') return <ReturnModal sale={sale} refunds={refunds} onClose={() => setView('sale')} onDone={onClose} />
  return (
    <Modal open onClose={onClose} title={`${receiptNo(sale.no) || t('sales.sale')}: ${peso(sale.total)}`}>
      <p className="mb-2 text-muted">{new Date(sale.createdAt).toLocaleString()}{sale.staffName && `, ${sale.staffName}`}</p>
      <ul className="mb-3 divide-y divide-line border-y border-line">
        {sale.items.map((i, n) => {
          const back = i.qty - returnable(sale, refunds)[n]
          return (
            <li key={n} className="flex justify-between gap-3 py-2">
              <span>{fmtQty(i.qty)} {i.unitName !== '-' && i.unitName} {i.name}{back > 0 && <span className="ml-2"><Badge tone="warn">{t('sales.returnedQty', { qty: fmtQty(back) })}</Badge></span>}</span>
              <span className="tabular-nums">{peso(i.amount ?? Math.round(i.price * i.qty))}</span>
            </li>
          )
        })}
      </ul>
      <div className="grid gap-2">
        <Button onClick={() => setView('receipt')}><ReceiptText className="size-5" aria-hidden /> {t('receipt.title')}</Button>
        {canReturn && <Button variant="secondary" onClick={() => setView('return')}><Undo2 className="size-5" aria-hidden /> {t('sales.return')}</Button>}
        {!sale.voided && refunds.length === 0 && (
          <Button variant="secondary" className="!text-danger-ink" onClick={async () => { if (await voidSale(sale.id)) toast(t('report.saleVoided'), () => unvoidSale(sale.id)); onClose() }}><X className="size-5" aria-hidden /> {t('sales.cancel')}</Button>
        )}
      </div>
    </Modal>
  )
}

/** Take items back: choose how many of each, how to give the money back, and whether they can be sold again. */
function ReturnModal({ sale, refunds, onClose, onDone }: { sale: Sale; refunds: Refund[]; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation()
  const { cashier } = useSettings()
  const toast = useToast()
  const left = returnable(sale, refunds)
  const [qtys, setQtys] = useState(() => sale.items.map(() => 0))
  const methods: PaymentMethod[] = sale.customerId ? ['utang', 'cash', 'gcash'] : ['cash', 'gcash', 'card']
  const [method, setMethod] = useState<PaymentMethod>(() => (methods.includes(sale.payment) ? sale.payment : methods[0]))
  const [restocked, setRestocked] = useState(true)
  const { items, amount } = refundQuote(sale, refunds, qtys)
  // Whole items go up one by one; a weighed item (0.75 kilo) comes back all at once.
  const step = (n: number, by: 1 | -1) => setQtys(qtys.map((x, i) => (i !== n ? x : by < 0 ? Math.max(0, Number.isInteger(left[n]) ? x - 1 : 0) : Number.isInteger(left[n]) ? Math.min(left[n], x + 1) : left[n])))

  return (
    <Modal open onClose={onClose} title={t('sales.return')}>
      <p className="mb-2 text-lg">{t('sales.returnHint')}</p>
      <ul className="mb-3 divide-y divide-line border-y border-line">
        {sale.items.map((i, n) => left[n] > 0 && (
          <li key={n} className="flex items-center gap-2 py-2">
            <span className="min-w-0 flex-1"><b className="block break-words">{i.name}</b><span className="text-sm text-muted">{t('sales.bought', { qty: fmtQty(left[n]), unit: i.unitName === '-' ? '' : i.unitName })}</span></span>
            <Button variant="secondary" className="w-14 !px-0" aria-label={t('sales.less', { name: i.name })} disabled={qtys[n] <= 0} onClick={() => step(n, -1)}><Minus className="size-6" aria-hidden /></Button>
            <span className="min-w-10 text-center text-2xl font-bold tabular-nums">{fmtQty(qtys[n])}</span>
            <Button variant="secondary" className="w-14 !px-0" aria-label={t('sales.more', { name: i.name })} disabled={qtys[n] >= left[n]} onClick={() => step(n, 1)}><Plus className="size-6" aria-hidden /></Button>
          </li>
        ))}
      </ul>
      <p className="mb-1 font-bold">{t('sales.giveBack')}</p>
      <div className="mb-2 grid grid-cols-3 gap-2">
        {methods.map((m) => <Choice key={m} on={method === m} onClick={() => setMethod(m)}>{m === 'utang' ? t('sales.offUtang') : t(`pay.${m}`)}</Choice>)}
      </div>
      <CheckRow checked={restocked} onChange={setRestocked}>{t('sales.restock')}</CheckRow>
      <Button className="mt-2 w-full text-xl" disabled={!items.length} onClick={async () => {
        const { refund, undo } = await refundSale(sale.id, qtys, method, restocked, cashier?.name)
        toast(t('sales.returnSaved', { amount: peso(refund.amount) }), undo)
        onDone()
      }}><Check className="size-6" aria-hidden /> {t('sales.returnAmount', { amount: peso(items.length ? amount : 0) })}</Button>
    </Modal>
  )
}
