import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { CalendarClock, Camera, Check, ClipboardList, History, Package, PackageMinus, Plus, ScanBarcode, Search, Star, Trash2, TriangleAlert, X } from 'lucide-react'
import { db, uid, type Product, type ProductUnit } from '../lib/db'
import { archiveProduct, newProduct, saveProduct } from '../lib/actions'
import { buttonClass } from '../lib/buttonClass'
import { setStockCount } from '../lib/inventory'
import { peso, toCentavos, toPesoString } from '../lib/money'
import { resizeImage } from '../lib/photo'
import { cleanQty, parseQty } from '../lib/qty'
import { isLow, matchesSearch, stockLabel } from '../lib/stock'
import { expiresSoon } from '../lib/expiry'
import { useSettings } from '../lib/settings'
import { useShowMore } from '../lib/useShowMore'
import { ActionBar, Badge, Button, Card, CheckRow, Choice, Empty, Field, Page, PinGate, ProductImage, RemovedSection, SearchInput, ShowMore, inputClass } from '../components/ui'
import { useToast } from '../lib/toast'
import { ExpiryNote } from '../components/ExpiryNote'
import { StarterProducts } from '../components/StarterProducts'
import { BarcodeScanner } from '../components/BarcodeScanner'
import { CountModal, RestockModal, StockOutModal } from '../components/StockPopups'
import { looksLikeBarcode, normalizeBarcode } from '../lib/barcode'

const NONE: Product[] = []
/** Wide screens in Advanced: the list is a table. */
const COLUMNS = 'lg:grid lg:grid-cols-[4rem_minmax(0,1fr)_14rem_8rem_8rem_6rem]'

export function ProductList() {
  const { t } = useTranslation()
  const { advanced, unlocked } = useSettings()
  const [params, setParams] = useSearchParams()
  const lowOnly = params.get('low') === '1'
  const expOnly = params.get('exp') === '1'
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const loaded = useLiveQuery(() => db.products.toArray(), [])
  const all = loaded ?? NONE
  const products = all.filter((p) => !p.archived)
  const removed = all.filter((p) => p.archived).sort((a, b) => a.name.localeCompare(b.name))
  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))].sort()
  const q = search.trim().toLowerCase()
  const expiring = products.filter((p) => expiresSoon(p))
  const list = (expOnly ? expiring : products)
    .filter((p) => matchesSearch(p, q) && (!lowOnly || isLow(p)) && (!category || p.category === category))
    .sort(expOnly
      ? (a, b) => a.expiry!.localeCompare(b.expiry!) // soonest first
      : (a, b) => Number(b.stock < 0) - Number(a.stock < 0) || Number(!!a.notStocked) - Number(!!b.notStocked) || a.name.localeCompare(b.name)) // below-zero first, not-stocked-yet last
  const filtered = lowOnly || expOnly
  const table = advanced && unlocked // cost and margin are for the owner
  const { limit, more, left } = useShowMore(list.length, `${q}|${category}|${lowOnly}|${expOnly}`)

  return (
    <Page title={t('nav.products')} wide nav>
      <div className="mb-3 flex gap-2">
        <SearchInput icon={Search} placeholder={t('products.search')} aria-label={t('products.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <Link to="/products/new" className={buttonClass('primary', 'shrink-0 !px-4')}><Plus className="size-5" aria-hidden /> {t('products.add')}</Link>
      </div>
      <div className={`mb-3 grid gap-2 lg:max-w-2xl ${expiring.length || expOnly ? 'grid-cols-3' : 'grid-cols-2'}`}>
        <Choice on={!filtered} onClick={() => setParams({})}>{t('products.all')} ({products.length})</Choice>
        <Choice on={lowOnly} onClick={() => setParams({ low: '1' })}><TriangleAlert className="size-5 shrink-0" aria-hidden /> {t('products.lowOnly')}</Choice>
        {(expiring.length > 0 || expOnly) && (
          <Choice on={expOnly} onClick={() => setParams({ exp: '1' })}><CalendarClock className="size-5 shrink-0" aria-hidden /> {t('products.expiringOnly', { count: expiring.length })}</Choice>
        )}
      </div>
      {advanced && categories.length > 0 && (
        <select className={`${inputClass} mb-3 lg:max-w-xs`} aria-label={t('products.category')} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">{t('products.allCategories')}</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
      )}

      {table && list.length > 0 && (
        <div className={`hidden gap-3 px-3 pb-2 font-bold text-muted ${COLUMNS}`} aria-hidden>
          <span className="col-span-2">{t('products.name')}</span><span>{t('products.stockNow')}</span><span className="text-right">{t('products.costShort')}</span><span className="text-right">{t('products.priceShort')}</span><span className="text-right">{t('products.margin')}</span>
        </div>
      )}
      <ul className={`grid grid-cols-1 gap-2 ${table ? '' : 'lg:grid-cols-2 2xl:grid-cols-3'}`}>
        {list.slice(0, limit).map((p) => {
          const price = p.units[0].price
          return (
            <li key={p.id} className="min-w-0">
              <Link to={`/products/${p.id}`} className={`flex items-center gap-3 rounded-xl border border-line bg-surface p-2 pr-3 hover:border-brand active:bg-sunken ${table ? COLUMNS : ''}`}>
                <ProductImage photo={p.photo} name={p.name} className="!w-16 shrink-0" />
                <div className={`min-w-0 flex-1 ${table ? 'lg:contents' : ''}`}>
                  <div className="min-w-0">
                    <div className="truncate text-lg font-bold">{p.name}</div>
                    {table && (p.sku || p.category) && <div className="hidden truncate text-sm text-muted lg:block">{[p.sku, p.category].filter(Boolean).join(', ')}</div>}
                  </div>
                  <div className="min-w-0">
                    {p.notStocked ? <div className="text-muted">{t('products.notStocked')}</div> : (
                      <div className={`flex flex-wrap items-center gap-x-2 ${isLow(p) ? 'font-bold text-danger-ink' : 'text-muted'}`}>
                        {p.stock < 0 ? <Badge tone="bad">{t('products.checkCount')}</Badge> : isLow(p) && <TriangleAlert className="size-4 shrink-0" aria-hidden />}<span>{stockLabel(p)}</span>
                      </div>
                    )}
                    <ExpiryNote product={p} />
                  </div>
                </div>
                {table && <div className="hidden text-right tabular-nums text-muted lg:block">{p.cost ? peso(p.cost) : '—'}</div>}
                <div className="text-right text-xl font-bold tabular-nums text-brand-ink">{peso(price)}</div>
                {table && <div className="hidden text-right tabular-nums text-muted lg:block">{p.cost && price ? `${Math.round(((price - p.cost) / price) * 100)}%` : '—'}</div>}
              </Link>
            </li>
          )
        })}
      </ul>
      <ShowMore more={more} left={left} />
      {loaded && list.length === 0 && (all.length === 0 ? (
        <Card title={t('products.starterTitle')} className="mt-4">
          <StarterProducts />
          <p className="mt-3 text-center text-muted">{t('products.starterOr')}</p>
        </Card>
      ) : <Empty icon={lowOnly ? Check : Package}>{lowOnly && !q && !category ? t('products.noLow') : products.length ? t('sell.noMatch') : t('products.empty')}</Empty>)}
      {!filtered && <RemovedSection items={removed.map((p) => ({
        id: p.id,
        label: p.name,
        detail: stockLabel(p),
        onRestore: async () => { await archiveProduct(p.id, false); toast(t('common.restored', { name: p.name }), () => archiveProduct(p.id)) },
      }))} />}
    </Page>
  )
}

interface UnitForm { id: string; name: string; factor: string; price: string; barcodes: string[] }

export function ProductEdit() {
  const { id = 'new' } = useParams()
  const { unlocked, unlock } = useSettings()
  return <PinGate unlocked={unlocked} onUnlock={unlock}><ProductLoader id={id} /></PinGate>
}

/** Waits for the product to load, then mounts the form with it as the starting values. */
function ProductLoader({ id }: { id: string }) {
  const { t } = useTranslation()
  const isNew = id === 'new'
  const existing = useLiveQuery(() => (isNew ? undefined : db.products.get(id)), [id])
  const [params] = useSearchParams()
  const [fresh] = useState(() => {
    // Coming from an unknown scanned barcode on Sell: the new product starts with that barcode.
    const p = newProduct()
    const code = params.get('barcode')
    if (code && looksLikeBarcode(code)) p.units[0].barcodes = [normalizeBarcode(code)]
    return p
  })
  if (!isNew && !existing) return <Page title={t('products.edit')}><p>…</p></Page>
  return <ProductForm key={id} isNew={isNew} initial={existing ?? fresh} existing={existing} />
}

const toUnitForm = (u: ProductUnit): UnitForm => ({ id: u.id, name: u.name, factor: String(u.factor), price: toPesoString(u.price), barcodes: u.barcodes ?? [] })

function ProductForm({ isNew, initial, existing }: { isNew: boolean; initial: Product; existing?: Product }) {
  const { t } = useTranslation()
  const { advanced } = useSettings()
  const navigate = useNavigate()
  const toast = useToast()

  const categories = useLiveQuery(async () => [...new Set((await db.products.toArray()).map((p) => p.category).filter(Boolean))].sort(), []) ?? []
  const suppliers = useLiveQuery(() => db.suppliers.orderBy('name').filter((s) => !s.archived).toArray(), []) ?? []

  // `initial` only seeds the form; `existing` stays live so restocks show immediately.
  const [p, setP] = useState<Product>(initial)
  const [units, setUnits] = useState<UnitForm[]>(() => initial.units.map(toUnitForm))
  const [cost, setCost] = useState(() => toPesoString(initial.cost))
  const [startStock, setStartStock] = useState('')
  const [popup, setPopup] = useState<'' | 'restock' | 'count' | 'out'>('')

  const set = (patch: Partial<Product>) => setP((prev) => ({ ...prev, ...patch }))
  const setUnit = (i: number, patch: Partial<UnitForm>) => setUnits((prev) => prev.map((u, j) => (j === i ? { ...u, ...patch } : u)))
  const live = existing ?? p // stock comes from the DB so restocks show immediately
  const price = toCentavos(units[0].price)
  const unitCost = toCentavos(cost)

  const valid = p.name.trim() && price > 0
  // A bigger unit that was started needs a name, a size and a price, or it would sell for ₱0. (Simple mode can't see them.)
  const incomplete = (u: UnitForm) => advanced && (!!u.name.trim() || !!u.factor || !!u.price || u.barcodes.length > 0) && !(u.name.trim() && Number(u.factor) > 1 && toCentavos(u.price) > 0)

  const save = async () => {
    if (units.slice(1).some(incomplete)) return toast(t('products.unitIncomplete'))
    const parsed: ProductUnit[] = units
      .filter((u, i) => i === 0 || (u.name.trim() && Number(u.factor) > 1))
      .map((u, i) => ({ id: u.id, name: u.name.trim() || t('products.unitDefault'), factor: i === 0 ? 1 : Math.round(Number(u.factor)), price: toCentavos(u.price), barcodes: u.barcodes }))
    const product: Product = { ...p, name: p.name.trim(), sku: p.sku?.trim() || undefined, category: p.category.trim(), baseUnit: parsed[0].name, units: parsed, cost: unitCost, stock: live.stock, notStocked: live.notStocked }
    await saveProduct(product)
    const start = parseQty(startStock, !!p.weighed)
    if (isNew && start > 0) await setStockCount(product.id, start, 'starting')
    toast(t('products.saved', { name: product.name }))
    navigate(-1)
  }

  const onPhoto = async (file?: File) => {
    if (file) set({ photo: await resizeImage(file) })
  }

  return (
    <Page title={isNew ? t('products.add') : t('products.edit')}>
      <Card className="mb-3">
        <div className="mb-4 flex items-center gap-3">
          <div className="w-28 shrink-0"><ProductImage photo={p.photo} name={p.name || '?'} /></div>
          <div className="grid flex-1 gap-2">
            <label className={buttonClass('secondary')}>
              <Camera className="size-5" aria-hidden /> {t('products.takePhoto')}
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => onPhoto(e.target.files?.[0])} />
            </label>
            {p.photo && <Button variant="ghost" onClick={() => set({ photo: undefined })}>{t('products.removePhoto')}</Button>}
          </div>
        </div>

        <Field label={t('products.name')}>
          <input className={inputClass} value={p.name} onChange={(e) => set({ name: e.target.value })} placeholder={t('products.namePlaceholder')} />
        </Field>
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Field label={t('products.price', { unit: units[0].name || t('products.unitDefault') })}>
            <input className={inputClass} inputMode="decimal" value={units[0].price} onChange={(e) => setUnit(0, { price: e.target.value })} placeholder="0" />
          </Field>
          <Field label={t('products.cost', { unit: units[0].name || t('products.unitDefault') })} hint={t('products.costHint')}>
            <input className={inputClass} inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0" />
          </Field>
        </div>
        {unitCost > 0 && price > 0 && (
          <p className={`mb-4 font-bold ${price < unitCost ? 'text-danger-ink' : 'text-brand-ink'}`}>
            {price < unitCost ? t('products.lossEach', { amount: peso(unitCost - price) }) : t('products.profitEach', { amount: peso(price - unitCost), percent: Math.round(((price - unitCost) / price) * 100) })}
          </p>
        )}
        {(advanced || units[0].barcodes.length > 0) && (
          <BarcodeField label={units.length > 1 ? t('scan.barcodesFor', { unit: units[0].name }) : t('scan.barcodes')} codes={units[0].barcodes} onChange={(barcodes) => setUnit(0, { barcodes })} />
        )}
        {isNew && (
          <Field label={t('products.startStock')} hint={t('products.startStockHint')}>
            <input className={inputClass} inputMode="decimal" value={startStock} onChange={(e) => setStartStock(cleanQty(e.target.value, !!p.weighed))} placeholder="0" />
          </Field>
        )}
      </Card>

      {!isNew && (
        <Card className="mb-3">
          <div className="font-bold text-muted">{t('products.stockNow')}</div>
          <div className={`mb-3 text-3xl font-bold ${isLow({ ...live, lowStock: p.lowStock }) ? 'text-danger-ink' : ''}`}>{stockLabel(live)}</div>
          {live.stock < 0 && <p className="-mt-2 mb-3 font-bold text-danger-ink">{t('products.belowZero')}</p>}
          <div className="-mt-2 mb-3 text-lg"><ExpiryNote product={live} /></div>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={() => setPopup('restock')}><Plus className="size-5" aria-hidden /> {t('products.addStock')}</Button>
            <Button variant="secondary" onClick={() => setPopup('count')}><ClipboardList className="size-5" aria-hidden /> {t('products.countStock')}</Button>
            {advanced && <Button variant="secondary" onClick={() => setPopup('out')}><PackageMinus className="size-5" aria-hidden /> {t('stock.takeOut')}</Button>}
            {advanced && <Link to={`/inventory/moves?product=${p.id}`} className={buttonClass('secondary')}><History className="size-5" aria-hidden /> {t('stock.history')}</Link>}
          </div>
        </Card>
      )}

      {advanced && (
        <Card title={t('products.advanced')} className="mb-3">
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label={t('products.category')}>
              <input className={inputClass} list="cats" value={p.category} onChange={(e) => set({ category: e.target.value })} placeholder={t('products.categoryPlaceholder')} />
              <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
            <Field label={t('products.sku')}>
              <input className={inputClass} value={p.sku ?? ''} onChange={(e) => set({ sku: e.target.value })} placeholder={t('products.skuPlaceholder')} />
            </Field>
            <Field label={t('products.lowStockAt')}>
              <input className={inputClass} inputMode="numeric" value={p.lowStock} onChange={(e) => set({ lowStock: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
            </Field>
            {suppliers.length > 0 && (
              <Field label={t('products.supplier')}>
                <select className={inputClass} value={p.supplierId ?? ''} onChange={(e) => set({ supplierId: e.target.value || undefined })}>
                  <option value="">{t('products.noSupplier')}</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
            )}
            <Field label={t('products.expiry')} hint={t('products.expiryHint')}>
              <input type="date" className={inputClass} value={p.expiry ?? ''} onChange={(e) => set({ expiry: e.target.value || undefined })} />
            </Field>
            {p.expiry && <Button variant="ghost" className="mb-3 self-center" onClick={() => set({ expiry: undefined })}><X className="size-5" aria-hidden /> {t('products.clearDate')}</Button>}
          </div>
          <CheckRow checked={p.favorite} onChange={(favorite) => set({ favorite })}><Star className="mr-1 inline size-5" aria-hidden /> {t('products.favorite')}</CheckRow>

          <h3 className="mb-1 mt-4 text-lg font-bold">{t('products.unitsTitle')}</h3>
          <Field label={t('products.baseUnit')} hint={t('products.baseUnitHint')}>
            <input className={inputClass} value={units[0].name} onChange={(e) => setUnit(0, { name: e.target.value })} />
          </Field>
          <CheckRow checked={!!p.weighed} onChange={(v) => set({ weighed: v || undefined })}>{t('products.weighed')}</CheckRow>
          <p className="mb-2 mt-2 text-sm text-muted">{t('products.otherUnitsHint', { base: units[0].name })}</p>
          {units.slice(1).map((u, k) => {
            const i = k + 1
            return (
              <div key={u.id} className="unit-row mb-3 grid grid-cols-2 gap-2 rounded-xl bg-sunken p-3">
                <div className="col-span-2 flex items-end gap-2">
                  <label className="min-w-0 flex-1"><span className="text-sm font-bold">{t('products.unitName')}</span><input className={inputClass} value={u.name} onChange={(e) => setUnit(i, { name: e.target.value })} placeholder={t('products.unitPlaceholder')} /></label>
                  <Button variant="ghost" className="!px-3" onClick={() => setUnits(units.filter((_, j) => j !== i))}><X className="size-5" aria-hidden /> {t('products.removeUnit')}</Button>
                </div>
                <label><span className="text-sm font-bold">{t('products.unitFactor', { base: units[0].name })}</span><input className={inputClass} inputMode="numeric" value={u.factor} onChange={(e) => setUnit(i, { factor: e.target.value.replace(/\D/g, '') })} /></label>
                <label><span className="text-sm font-bold">{t('products.unitPrice')}</span><input className={inputClass} inputMode="decimal" value={u.price} onChange={(e) => setUnit(i, { price: e.target.value })} /></label>
                <div className="col-span-2">
                  <BarcodeField label={t('scan.barcodesFor', { unit: u.name || '…' })} codes={u.barcodes} onChange={(barcodes) => setUnit(i, { barcodes })} />
                </div>
                {incomplete(u) && <p className="col-span-2 font-bold text-accent-ink">{t('products.unitIncomplete')}</p>}
              </div>
            )
          })}
          <Button variant="secondary" className="w-full" onClick={() => setUnits([...units, { id: uid(), name: '', factor: '', price: '', barcodes: [] }])}><Plus className="size-5" aria-hidden /> {t('products.addUnit')}</Button>
        </Card>
      )}

      <ActionBar>
        {!isNew && (
          <Button variant="secondary" onClick={async () => { await archiveProduct(p.id); toast(t('products.removed', { name: p.name }), () => archiveProduct(p.id, false)); navigate(-1) }}>
            <Trash2 className="size-5" aria-hidden /> {t('common.remove')}
          </Button>
        )}
        <Button className="flex-1 text-xl" disabled={!valid} onClick={save}><Check className="size-6" aria-hidden /> {t('common.save')}</Button>
      </ActionBar>

      {!isNew && popup === 'restock' && <RestockModal product={live} onClose={() => setPopup('')} onSaved={async () => {
        // Add stock can change cost and expiry: copy them into the form so Save doesn't write the old values back.
        const fresh = await db.products.get(p.id)
        if (fresh) { setCost(toPesoString(fresh.cost)); set({ expiry: fresh.expiry }) }
      }} />}
      {!isNew && popup === 'count' && <CountModal product={live} onClose={() => setPopup('')} />}
      {!isNew && popup === 'out' && <StockOutModal product={live} onClose={() => setPopup('')} />}
    </Page>
  )
}

/** The barcodes of one unit: shown as chips with a remove button, plus a box to type one or a camera scan. */
function BarcodeField({ label, codes, onChange }: { label: string; codes: string[]; onChange: (codes: string[]) => void }) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState('')
  const [scanning, setScanning] = useState(false)
  const add = (raw: string) => {
    const code = normalizeBarcode(raw)
    if (code && !codes.includes(code)) onChange([...codes, code])
    setTyped('')
    setScanning(false)
  }
  return (
    <div className="mb-4">
      <span className="mb-1 block font-bold">{label}</span>
      {codes.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {codes.map((c) => (
            <li key={c} className="flex items-center gap-1 rounded-xl bg-sunken pl-3 text-lg font-bold tracking-wide">
              {c}
              <button type="button" className="flex min-h-14 min-w-14 items-center justify-center rounded-xl" aria-label={t('scan.removeBarcode', { code: c })} onClick={() => onChange(codes.filter((x) => x !== c))}><X className="size-5" aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_auto_auto]">
        <input className={`${inputClass} max-sm:col-span-2`} inputMode="numeric" aria-label={label} placeholder="4800…" value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, '').slice(0, 14))}
          onKeyDown={(e) => { if (e.key === 'Enter' && looksLikeBarcode(typed)) { e.preventDefault(); add(typed) } }} />
        <Button variant="secondary" className="!px-4" disabled={!looksLikeBarcode(typed)} onClick={() => add(typed)}><Plus className="size-5" aria-hidden /> {t('scan.addBarcode')}</Button>
        <Button variant="secondary" className="!px-4" onClick={() => setScanning(true)}><ScanBarcode className="size-5" aria-hidden /> {t('scan.scan')}</Button>
      </div>
      <span className="mt-1 block text-sm text-muted">{t('scan.barcodeHint')}</span>
      {scanning && <BarcodeScanner onCode={add} onClose={() => setScanning(false)} />}
    </div>
  )
}
