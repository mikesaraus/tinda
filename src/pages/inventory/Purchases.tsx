import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Check, Copy, PackageCheck, Plus, Search, Send, Share2, Trash2, Truck, X } from 'lucide-react'
import { db, type Product, type PurchaseItem, type PurchaseOrder, type PurchaseStatus } from '../../lib/db'
import { createPurchase, deletePurchase, editPurchase, purchaseItem, receivePurchase } from '../../lib/inventory'
import { peso, toCentavos, toPesoString } from '../../lib/money'
import { cleanQty, fmtQty, parseQty, roundQty } from '../../lib/qty'
import { useSettings } from '../../lib/settings'
import { matchesSearch, stockLabel } from '../../lib/stock'
import { useToast } from '../../lib/toast'
import { ActionBar, Badge, Button, Card, Choice, Empty, Modal, Page, PinGate, ProductImage, SearchInput, inputClass } from '../../components/ui'
import { SupplierForm } from './Suppliers'

const TONES: Record<PurchaseStatus, 'plain' | 'warn' | 'good' | 'bad'> = { draft: 'plain', ordered: 'warn', received: 'good', cancelled: 'bad' }
const orderTotal = (items: PurchaseItem[]) => items.reduce((s, i) => s + Math.round(i.qty * i.cost), 0)

export function PurchaseList() {
  const { unlocked, unlock } = useSettings()
  return <PinGate unlocked={unlocked} onUnlock={unlock}><ListBody /></PinGate>
}

function ListBody() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [filter, setFilter] = useState<'open' | 'closed'>('open')
  const all = useLiveQuery(() => db.purchases.orderBy('createdAt').reverse().toArray(), [])
  const isOpen = (o: PurchaseOrder) => o.status === 'draft' || o.status === 'ordered'
  const list = (all ?? []).filter((o) => isOpen(o) === (filter === 'open'))
  return (
    <Page title={t('purchase.title')} wide right={<Button className="!px-4" onClick={async () => navigate(`/inventory/orders/${await createPurchase(undefined, [])}`)}><Plus className="size-5" aria-hidden /> {t('purchase.new')}</Button>}>
      <div className="mb-3 grid grid-cols-2 gap-2 lg:max-w-xl">
        {(['open', 'closed'] as const).map((f) => <Choice key={f} on={filter === f} onClick={() => setFilter(f)}>{t(`purchase.${f}`)}</Choice>)}
      </div>
      <ul className="grid gap-2 lg:grid-cols-2">
        {list.map((o) => (
          <li key={o.id}>
            <Link to={`/inventory/orders/${o.id}`} className="flex min-h-16 items-center gap-3 rounded-xl border border-line bg-surface p-4 hover:border-brand active:bg-sunken">
              <span className="min-w-0 flex-1"><b className="block truncate text-lg">{o.supplierName || t('products.noSupplier')}</b><span className="text-muted">{t('purchase.no', { no: o.no })}, {new Date(o.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}, {t('purchase.items', { count: o.items.length })}</span></span>
              <span className="text-right"><b className="block text-lg tabular-nums">{peso(orderTotal(o.items))}</b><Badge tone={TONES[o.status]}>{t(`purchase.status.${o.status}`)}</Badge></span>
            </Link>
          </li>
        ))}
      </ul>
      {all && list.length === 0 && <Empty icon={Truck}>{t('purchase.empty')}</Empty>}
    </Page>
  )
}

export function PurchaseDetail() {
  const { unlocked, unlock } = useSettings()
  const { id = '' } = useParams()
  return <PinGate unlocked={unlocked} onUnlock={unlock}><DetailBody id={id} /></PinGate>
}

function DetailBody({ id }: { id: string }) {
  const { t } = useTranslation()
  const { settings } = useSettings()
  const toast = useToast()
  const navigate = useNavigate()
  const [popup, setPopup] = useState<'' | 'add' | 'receive' | 'supplier'>('')
  const order = useLiveQuery(async () => (await db.purchases.get(id)) ?? null, [id])
  const suppliers = useLiveQuery(() => db.suppliers.orderBy('name').filter((s) => !s.archived).toArray(), []) ?? []
  if (order === undefined) return <Page title={t('purchase.title')}><p>…</p></Page>
  if (order === null) return <Page title={t('purchase.title')}><Empty icon={Truck}>{t('purchase.gone')}</Empty></Page>

  const draft = order.status === 'draft'
  const setItems = (change: (items: PurchaseItem[]) => PurchaseItem[]) => editPurchase(id, (o) => ({ items: change(o.items) }))
  const setItem = (productId: string, patch: Partial<PurchaseItem>) => setItems((items) => items.map((i) => (i.productId === productId ? { ...i, ...patch } : i)))
  const setSupplier = (supplierId: string) => editPurchase(id, () => ({ supplierId: supplierId || undefined, supplierName: suppliers.find((s) => s.id === supplierId)?.name ?? '' }))
  const started = order.items.some((i) => i.received > 0)

  /** The order as a message for the supplier. Prices are left out: they are the store's own notes. */
  const send = async () => {
    const text = [t('purchase.message', { store: settings.storeName }), ...order.items.map((i) => `- ${i.name}: ${fmtQty(i.qty)} ${i.unitName}`)].join('\n')
    if ('share' in navigator) return navigator.share({ text }).catch(() => {})
    await (navigator as Navigator).clipboard.writeText(text)
    toast(t('purchase.copied'))
  }
  const complete = order.items.length > 0 && order.items.every((i) => i.qty > 0)
  const setStatus = async (status: PurchaseStatus, message: string) => {
    const before = order
    await editPurchase(id, () => ({ status, orderedAt: status === 'ordered' ? Date.now() : before.orderedAt }))
    toast(message, () => editPurchase(id, () => ({ status: before.status, orderedAt: before.orderedAt })))
  }

  return (
    <Page title={t('purchase.no', { no: order.no })} right={<Badge tone={TONES[order.status]}>{t(`purchase.status.${order.status}`)}</Badge>}>
      <Card className="mb-3">
        {draft ? (
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1"><span className="mb-1 block font-bold">{t('products.supplier')}</span>
              <select className={inputClass} value={order.supplierId ?? ''} onChange={(e) => setSupplier(e.target.value)}>
                <option value="">{t('products.noSupplier')}</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <Button variant="secondary" className="!px-4" onClick={() => setPopup('supplier')}><Plus className="size-5" aria-hidden /> {t('suppliers.add')}</Button>
          </div>
        ) : (
          <div><b className="block text-xl">{order.supplierName || t('products.noSupplier')}</b>{order.orderedAt && <span className="text-muted">{t('purchase.orderedOn', { date: new Date(order.orderedAt).toLocaleDateString([], { month: 'long', day: 'numeric' }) })}</span>}</div>
        )}
      </Card>

      <Card title={t('purchase.lines')} className="mb-3">
        {order.items.length === 0 && <p className="text-muted">{t('purchase.noLines')}</p>}
        <ul className="divide-y divide-line">
          {order.items.map((i) => (
            <li key={i.productId} className="py-3">
              <div className="flex items-center justify-between gap-2">
                <b className="min-w-0 break-words text-lg">{i.name}</b>
                {draft ? <Button variant="ghost" className="!px-3" aria-label={t('sell.removeLine', { name: i.name })} onClick={() => setItems((items) => items.filter((x) => x.productId !== i.productId))}><X className="size-5" aria-hidden /></Button> : <span className="tabular-nums">{peso(Math.round(i.qty * i.cost))}</span>}
              </div>
              {draft ? <DraftLine item={i} onChange={(patch) => setItem(i.productId, patch)} /> : (
                <div className="flex justify-between text-muted"><span>{fmtQty(i.qty)} {i.unitName}{i.cost > 0 && ` × ${peso(i.cost)}`}</span><span className={i.received >= i.qty ? 'font-bold text-brand-ink' : ''}>{t('purchase.received', { received: fmtQty(i.received), qty: fmtQty(i.qty) })}</span></div>
              )}
            </li>
          ))}
        </ul>
        {draft && <Button variant="secondary" className="mt-3 w-full" onClick={() => setPopup('add')}><Plus className="size-5" aria-hidden /> {t('purchase.addProduct')}</Button>}
        {order.items.length > 0 && <div className="mt-3 flex justify-between border-t border-line pt-3 text-xl font-bold"><span>{t('sell.total')}</span><span className="tabular-nums">{peso(orderTotal(order.items))}</span></div>}
      </Card>

      {order.items.length > 0 && order.status !== 'cancelled' && (
        <Button variant="secondary" className="mb-2 w-full" onClick={send}>{'share' in navigator ? <Share2 className="size-5" aria-hidden /> : <Copy className="size-5" aria-hidden />} {t('purchase.send')}</Button>
      )}
      {order.status === 'ordered' && <Button variant="secondary" className="w-full" onClick={() => setStatus(started ? 'received' : 'cancelled', t('purchase.closedMsg'))}><X className="size-5" aria-hidden /> {started ? t('purchase.closeRest') : t('purchase.cancel')}</Button>}

      {(draft || order.status === 'ordered') && (
        <ActionBar>
          {draft && <Button variant="secondary" onClick={async () => { toast(t('purchase.deleted'), await deletePurchase(id)); navigate(-1) }}><Trash2 className="size-5" aria-hidden /> {t('purchase.delete')}</Button>}
          {draft && <Button variant="secondary" className="flex-1" disabled={!complete} onClick={() => setStatus('ordered', t('purchase.markedOrdered'))}><Send className="size-5" aria-hidden /> {t('purchase.markOrdered')}</Button>}
          <Button className="flex-1" disabled={!complete} onClick={() => setPopup('receive')}><PackageCheck className="size-5" aria-hidden /> {t('purchase.receive')}</Button>
        </ActionBar>
      )}

      {popup === 'supplier' && <SupplierForm onClose={() => setPopup('')} onSaved={async (supplierId) => { const s = await db.suppliers.get(supplierId); await editPurchase(id, () => ({ supplierId, supplierName: s?.name ?? '' })) }} />}
      {popup === 'add' && <AddProduct have={order.items.map((i) => i.productId)} onClose={() => setPopup('')} onPick={async (p) => { await setItems((items) => (items.some((i) => i.productId === p.id) ? items : [...items, purchaseItem(p, 1)])); setPopup('') }} />}
      {popup === 'receive' && <Receive order={order} onClose={() => setPopup('')} />}
    </Page>
  )
}

/** Quantity, unit and price of one line. Kept as typed text, and saved as numbers on every change. */
function DraftLine({ item, onChange }: { item: PurchaseItem; onChange: (patch: Partial<PurchaseItem>) => void }) {
  const { t } = useTranslation()
  const product = useLiveQuery(() => db.products.get(item.productId), [item.productId])
  const decimals = !!product?.weighed && item.factor === 1
  const [qty, setQty] = useState(String(item.qty))
  const [cost, setCost] = useState(toPesoString(item.cost))
  return (
    <div className="mt-1 grid grid-cols-3 gap-2">
      <label><span className="text-sm font-bold">{t('purchase.qty')}</span><input className={inputClass} inputMode="decimal" value={qty} onChange={(e) => { const v = cleanQty(e.target.value, decimals); setQty(v); onChange({ qty: parseQty(v, decimals) }) }} /></label>
      <label><span className="text-sm font-bold">{t('products.unitName')}</span>
        <select className={inputClass} value={item.unitId} onChange={(e) => {
          const u = product?.units.find((x) => x.id === e.target.value)
          if (!u || !product) return
          const next = Math.round(product.cost * u.factor)
          setCost(toPesoString(next))
          onChange({ unitId: u.id, unitName: u.name, factor: u.factor, cost: next })
        }}>
          {(product?.units ?? [{ id: item.unitId, name: item.unitName }]).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </label>
      <label><span className="text-sm font-bold">{t('purchase.price', { unit: item.unitName })}</span><input className={inputClass} inputMode="decimal" value={cost} placeholder="0" onChange={(e) => { setCost(e.target.value); onChange({ cost: toCentavos(e.target.value) }) }} /></label>
    </div>
  )
}

function AddProduct({ have, onPick, onClose }: { have: string[]; onPick: (p: Product) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const products = useLiveQuery(() => db.products.filter((p) => !p.archived).toArray(), []) ?? []
  const list = products.filter((p) => !have.includes(p.id) && matchesSearch(p, search.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 60)
  return (
    <Modal open onClose={onClose} title={t('purchase.addProduct')}>
      <SearchInput icon={Search} className="mb-3 shrink-0" placeholder={t('products.search')} aria-label={t('products.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="grid gap-2">
        {list.map((p) => (
          <button key={p.id} onClick={() => onPick(p)} className="flex min-h-14 items-center gap-3 rounded-xl border border-line-strong p-2 text-left hover:bg-sunken active:bg-sunken">
            <ProductImage photo={p.photo} name={p.name} className="!w-12 shrink-0" />
            <span className="min-w-0 flex-1"><b className="block break-words">{p.name}</b><span className="text-sm text-muted">{stockLabel(p)}</span></span>
          </button>
        ))}
      </div>
      {list.length === 0 && <Empty icon={Search}>{t('sell.noMatch')}</Empty>}
    </Modal>
  )
}

/** Check what really arrived. It starts with everything still missing, at the price on the order. */
function Receive({ order, onClose }: { order: PurchaseOrder; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const products = useLiveQuery(async () => new Map((await db.products.bulkGet(order.items.map((i) => i.productId))).filter((p) => !!p).map((p) => [p.id, p])), [order.id])
  const [rows, setRows] = useState(() => order.items.map((i) => ({ qty: String(Math.max(0, roundQty(i.qty - i.received))), cost: toPesoString(i.cost), expiry: '' })))
  const set = (n: number, patch: Partial<(typeof rows)[number]>) => setRows(rows.map((r, i) => (i === n ? { ...r, ...patch } : r)))
  const decimals = (i: PurchaseItem) => !!products?.get(i.productId)?.weighed && i.factor === 1
  const lines = rows.map((r, n) => ({ qty: parseQty(r.qty, decimals(order.items[n])), cost: toCentavos(r.cost), expiry: r.expiry || undefined }))
  const total = lines.reduce((s, l) => s + Math.round(l.qty * l.cost), 0)
  return (
    <Modal open wide onClose={onClose} title={t('purchase.receive')}>
      <p className="mb-3 text-lg">{t('purchase.receiveHint')}</p>
      <ul className="mb-3 divide-y divide-line border-y border-line">
        {order.items.map((i, n) => (
          <li key={i.productId} className="py-3">
            <b className="block break-words text-lg">{i.name}</b>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Small label={t('purchase.arrived', { unit: i.unitName })}><input className={inputClass} inputMode="decimal" value={rows[n].qty} onChange={(e) => set(n, { qty: cleanQty(e.target.value, decimals(i)) })} /></Small>
              <Small label={t('purchase.price', { unit: i.unitName })}><input className={inputClass} inputMode="decimal" value={rows[n].cost} placeholder="0" onChange={(e) => set(n, { cost: e.target.value })} /></Small>
              <Small label={t('purchase.expiry')} className="max-sm:col-span-2"><input type="date" className={inputClass} value={rows[n].expiry} onChange={(e) => set(n, { expiry: e.target.value })} /></Small>
            </div>
          </li>
        ))}
      </ul>
      <div className="mb-3 flex justify-between text-xl font-bold"><span>{t('sell.total')}</span><span className="tabular-nums">{peso(total)}</span></div>
      <Button className="w-full shrink-0 text-xl" disabled={!lines.some((l) => l.qty > 0)} onClick={async () => {
        const undo = await receivePurchase(order.id, lines)
        toast(t('purchase.receivedMsg'), undo)
        onClose()
      }}><Check className="size-6" aria-hidden /> {t('purchase.addToStock')}</Button>
    </Modal>
  )
}

function Small({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={className}><span className="text-sm font-bold">{label}</span>{children}</label>
}
