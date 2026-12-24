import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Minus, Package, PencilLine, Percent, Plus, ReceiptText, ScanBarcode, Search, ShoppingBasket, Trash2, TriangleAlert, X } from 'lucide-react'
import { db, uid, type CartLine, type Discount, type OpenOrder, type Product, type ProductUnit } from '../lib/db'
import { assignBarcode, closeOrder, editOrder, payOrder, removeBarcode, renameOrder, restoreOrder, setOrderDiscount, voidSale } from '../lib/actions'
import { SCAN_GAP, findBarcode, looksLikeBarcode, normalizeBarcode } from '../lib/barcode'
import { peso } from '../lib/money'
import { cartTotal, discountAmount, lineTotal, orderTotal } from '../lib/order'
import { fmtQty, roundQty } from '../lib/qty'
import { useSettings } from '../lib/settings'
import { matchesSearch } from '../lib/stock'
import { useShowMore } from '../lib/useShowMore'
import { useToast } from '../lib/toast'
import { useWide } from '../lib/useWide'
import { BarcodeScanner } from '../components/BarcodeScanner'
import { openReceipt } from '../lib/receipt'
import { PayModal, type Payment } from '../components/sell/PayModal'
import { AssignBarcode, CashierButton, DiscountPad, OtherAmount, QtyPad, RenameOrder, UnitPicker, WeighPad } from '../components/sell/Popups'
import { Button, Choice, Empty, Modal, Page, ProductImage, SearchInput, ShowMore, inputClass } from '../components/ui'

const NO_PRODUCTS: Product[] = [] // stable while loading, so the memos below don't rerun
const NO_LINES: CartLine[] = []
const ACTIVE_ORDER_KEY = 'activeOrder' // the order Sell adds to, kept across reloads

export default function Sell() {
  const { t } = useTranslation()
  const { settings, advanced, expert, cashier } = useSettings()
  const toast = useToast()
  const wide = useWide()

  // Carts are open orders in the database, so an unpaid cart survives closing the app.
  // Simple/Advanced use one order; Expert keeps several (tables, dine-in) and switches between them.
  const orders = useLiveQuery(() => db.openOrders.orderBy('createdAt').toArray(), [])
  const [activeId, setActiveIdState] = useState(() => localStorage.getItem(ACTIVE_ORDER_KEY) || uid())
  const setActiveId = (id: string) => { localStorage.setItem(ACTIVE_ORDER_KEY, id); setActiveIdState(id) }
  // An id with no saved order yet is a new, empty order: it is saved when the first item is added.
  const active: OpenOrder | undefined = orders?.find((o) => o.id === activeId) ?? (expert ? undefined : orders?.[0])
  const orderId = active?.id ?? activeId
  const cart = active?.items ?? NO_LINES
  const showOrders = expert || (orders?.length ?? 0) > 1 // never hide an unpaid order, even after leaving Expert
  const orderLabel = (n: number) => t('orders.label', { n })
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [unitPick, setUnitPick] = useState<Product | null>(null)
  const [weighing, setWeighing] = useState<Product | null>(null)
  const [popup, setPopup] = useState<'' | 'cart' | 'other' | 'pay' | 'scan' | 'rename' | 'discount'>('')
  const [unknownCode, setUnknownCode] = useState('')
  const [qtyKey, setQtyKey] = useState('') // cart line whose quantity is being typed
  const searchBox = useRef<HTMLInputElement>(null)
  const closePopup = () => setPopup('')

  /** Change the current order's items (saved right away). Ignored until the open orders have loaded. */
  const editCart = (change: (items: CartLine[]) => CartLine[]) => {
    if (!orders) return
    if (orderId !== activeId) setActiveId(orderId)
    return editOrder(orderId, change, orderLabel)
  }

  const loaded = useLiveQuery(() => db.products.filter((p) => !p.archived).toArray(), [])
  const products = loaded ?? NO_PRODUCTS
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const categories = useMemo(() => [...new Set(products.map((p) => p.category).filter(Boolean))].sort(), [products])
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products
      .filter((p) => matchesSearch(p, q) && (!category || p.category === category))
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || Number(!!a.notStocked) - Number(!!b.notStocked) || a.name.localeCompare(b.name)) // not stocked yet go last
  }, [products, search, category])
  const { limit, more, left } = useShowMore(shown.length, `${search}|${category}`)

  // Base units of each product in all open orders, to flag lines that go past the recorded stock (the sale is still allowed).
  const inCartBase = new Map<string, number>()
  for (const l of (orders ?? []).flatMap((o) => o.items)) if (l.productId) inCartBase.set(l.productId, (inCartBase.get(l.productId) ?? 0) + l.qty * l.factor)
  const overStock = (l: CartLine) => {
    const p = l.productId ? byId.get(l.productId) : undefined
    return p && roundQty(inCartBase.get(p.id) ?? 0) > p.stock ? p : undefined
  }
  const inCart = new Map<string, number>()
  for (const l of cart) if (l.productId) inCart.set(l.productId, roundQty((inCart.get(l.productId) ?? 0) + l.qty))

  const subtotal = cartTotal(cart)
  const discount = discountAmount(subtotal, active?.discount)
  const total = subtotal - discount
  const count = cart.reduce((s, l) => s + (Number.isInteger(l.qty) ? l.qty : 1), 0) // 0.75 kilo counts as one item

  /** `amount` fixes the line's price when it was asked for in pesos ("₱50 of rice"). */
  const add = (p: Product, u: ProductUnit, qty = 1, amount?: number) => {
    // A line sold by peso amount stays its own line, so its exact price is kept.
    const key = amount === undefined ? `${p.id}:${u.id}` : uid()
    editCart((c) => {
      const existing = c.find((l) => l.key === key)
      if (existing) return c.map((l) => (l.key === key ? { ...l, qty: roundQty(l.qty + qty) } : l))
      return [...c, { key, productId: p.id, name: p.name, unitName: u.name, factor: u.factor, qty, price: u.price, cost: p.cost * u.factor, ...(amount === undefined ? {} : { amount }) }]
    })
    setUnitPick(null)
    setWeighing(null)
  }
  const addUnit = (p: Product, u: ProductUnit) => {
    setUnitPick(null)
    if (p.weighed && u.factor === 1) setWeighing(p)
    else add(p, u)
  }
  const tapProduct = (p: Product) => (p.units.length > 1 ? setUnitPick(p) : addUnit(p, p.units[0]))

  /** A scanned or typed barcode: add the matching unit, or ask which product it is. */
  const onBarcode = (raw: string) => {
    if (popup === 'scan') closePopup()
    const hit = findBarcode(products, raw)
    if (hit) {
      addUnit(hit.product, hit.unit)
      navigator.vibrate?.(40)
    } else {
      setUnknownCode(normalizeBarcode(raw))
    }
  }
  // Scans made while products are still loading wait here, so none is lost or mistaken for a new barcode.
  const ready = !!loaded && !!orders
  const waiting = useRef<string[]>([])
  const scan = (raw: string) => { if (ready) onBarcode(raw); else waiting.current.push(raw) }
  const latest = useRef({ scan, onBarcode, canPay: false })
  useEffect(() => { latest.current = { scan, onBarcode, canPay: cart.length > 0 } })
  useEffect(() => {
    if (ready) for (const code of waiting.current.splice(0)) latest.current.onBarcode(code)
  }, [ready])

  // USB/Bluetooth scanners type the digits very fast and press Enter. Listen when no box or popup has focus.
  // Computer keyboards: F2 = search, F9 = pay.
  useEffect(() => {
    let buffer = ''
    let last = 0
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return
      if (e.key === 'F2') { e.preventDefault(); return searchBox.current?.focus() }
      if (e.key === 'F9') { e.preventDefault(); if (latest.current.canPay) setPopup('pay'); return }
      if ((e.target as HTMLElement).closest?.('input, textarea, select')) return
      if (e.timeStamp - last > SCAN_GAP) buffer = ''
      last = e.timeStamp
      if (e.key === 'Enter') {
        if (looksLikeBarcode(buffer)) {
          e.preventDefault() // don't also "click" the product tile that has focus
          latest.current.scan(buffer)
        }
        buffer = ''
      } else if (/^\d$/.test(e.key)) {
        buffer += e.key
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** Enter in the search box: a scanned code, or the only product that matches. */
  const onSearchEnter = () => {
    if (looksLikeBarcode(search)) scan(search.trim())
    else if (search.trim() && shown.length === 1) tapProduct(shown[0])
    else return
    setSearch('')
  }

  /** A typed or stepped quantity (e.g. 20 for a bulk buy). 0 removes the line (an Undo toast would sit under the open cart). */
  const setQty = (key: string, qty: (now: number) => number) => {
    // A new quantity goes back to price × quantity, even for a line first sold by peso amount.
    editCart((c) => c.map((l) => (l.key === key ? { ...l, qty: roundQty(qty(l.qty)), amount: undefined } : l)).filter((l) => l.qty > 0))
    setQtyKey('')
    if (cart.every((l) => l.key === key && qty(l.qty) <= 0)) closePopup() // emptied: the cart popup must not come back with the next item
  }
  const qtyLine = cart.find((l) => l.key === qtyKey)
  const isWeighed = (l: CartLine) => l.factor === 1 && !!l.productId && !!byId.get(l.productId)?.weighed

  /** Pay the current order: the sale is saved and the order closes. Undo voids the sale and reopens the order. */
  const finish = async ({ method, cash, customer, parts }: Payment) => {
    const { sale, order } = await payOrder(orderId, { payment: method, parts, cashReceived: cash, customerId: customer?.id, ...(advanced ? { taxRate: settings.taxRate, staff: cashier } : {}) })
    setActiveId(uid()) // the next tap starts a new order
    closePopup()
    const owed = parts?.find((p) => p.method === 'utang')?.amount ?? sale.total
    const msg = customer ? t('sell.savedUtang', { amount: peso(owed), name: customer.name }) : t('sell.saved', { amount: peso(sale.total) })
    toast(msg, async () => { await voidSale(sale.id); await restoreOrder(order); setActiveId(order.id) },
      advanced ? { label: t('receipt.title'), icon: ReceiptText, run: () => openReceipt(sale.id) } : undefined)
  }

  /** Clear all (Expert: close the order), with Undo. */
  const clearCart = async () => {
    const order = await closeOrder(orderId)
    closePopup()
    setActiveId(uid())
    if (order) toast(expert ? t('orders.closed', { label: order.label }) : t('sell.cleared'), async () => { await restoreOrder(order); setActiveId(order.id) })
  }
  const saveDiscount = async (d: Discount | undefined) => { await setOrderDiscount(orderId, d); closePopup() }
  const clearButton = <Button variant="secondary" className="!px-3" onClick={clearCart}><Trash2 className="size-5" aria-hidden /> {expert ? t('orders.close') : t('sell.clear')}</Button>
  const cartTitle = expert ? active?.label ?? t('orders.new') : t('sell.cart')

  // The cart's item rows: in a popup on phones, and in the side panel on tablets and computers.
  const cartLines = (
    <ul className="divide-y divide-dashed divide-line-strong">
      {cart.map((l) => {
        const over = overStock(l)
        return (
          <li key={l.key} className="py-2.5">
            <div className="flex items-baseline gap-2 font-bold"><span className="min-w-0 flex-1 break-words">{l.name}</span><span className="tabular-nums">{peso(lineTotal(l))}</span></div>
            <div className="mt-1 flex items-center gap-1.5">
              <span className="min-w-0 flex-1 text-muted">{peso(l.price)} / {l.unitName}</span>
              {isWeighed(l) ? (
                <Button variant="ghost" className="w-14 !px-0" onClick={() => setQty(l.key, () => 0)} aria-label={t('sell.removeLine', { name: l.name })}><X className="size-6" aria-hidden /></Button>
              ) : (
                <Button variant="secondary" className="w-14 !px-0" onClick={() => setQty(l.key, (n) => n - 1)} aria-label={t('sell.less')}><Minus className="size-6" aria-hidden /></Button>
              )}
              <button onClick={() => setQtyKey(l.key)} aria-label={t('sell.qtyEdit', { name: l.name })}
                className="min-h-14 min-w-14 rounded-xl border-2 border-dashed border-line-strong px-2 text-center text-2xl font-bold tabular-nums hover:bg-sunken active:bg-sunken">
                {fmtQty(l.qty)}
              </button>
              {!isWeighed(l) && <Button variant="secondary" className="w-14 !px-0" onClick={() => setQty(l.key, (n) => n + 1)} aria-label={t('sell.more')}><Plus className="size-6" aria-hidden /></Button>}
            </div>
            {over && <div className="mt-1 flex items-start gap-1 text-sm font-bold text-accent-ink"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {t('sell.stockLow', { stock: fmtQty(Math.max(0, over.stock)), unit: over.baseUnit })}</div>}
          </li>
        )
      })}
    </ul>
  )
  const totals = (
    <div className="border-t-2 border-dashed border-line-strong pt-2">
      {discount > 0 && (
        <>
          <div className="flex justify-between text-muted"><span>{t('sell.subtotal')}</span><span className="tabular-nums">{peso(subtotal)}</span></div>
          <div className="flex justify-between gap-2 font-bold text-brand-ink"><span>{active?.discount?.label ?? t('discount.title')}</span><span className="tabular-nums">−{peso(discount)}</span></div>
        </>
      )}
      <div className="flex items-baseline justify-between"><span className="text-xl font-bold">{t('sell.total')}</span><span className="text-3xl font-bold tabular-nums">{peso(total)}</span></div>
    </div>
  )
  const canDiscount = advanced || !!active?.discount // a discount given before switching to Simple can still be removed
  const extraButtons = (
    <div className={`grid gap-2 ${canDiscount ? 'grid-cols-2' : ''}`}>
      {clearButton}
      {canDiscount && <Button variant="secondary" className="!px-3" onClick={() => setPopup('discount')}><Percent className="size-5" aria-hidden /> {t('discount.title')}</Button>}
    </div>
  )

  return (
    <Page title={t('nav.sellShort')} wide="full" right={<CashierButton />}>
      <div className="lg:flex lg:items-start lg:gap-5">
        <div className="min-w-0 flex-1">
          {showOrders && orders && (
            // Wraps instead of scrolling sideways, so every open order is always in view. Sticks under the
            // page header (4.5rem tall at every screen size), so a different order is one tap away from anywhere in the list.
            <div data-testid="order-row" className="sticky top-[4.5rem] z-10 -mx-3 -mt-3 mb-3 flex flex-wrap gap-2 border-b border-line bg-canvas px-3 py-3 lg:-mx-6 lg:-mt-5 lg:px-6">
              {orders.map((o) => (
                <Choice key={o.id} on={o.id === active?.id} onClick={() => setActiveId(o.id)} className="max-w-[12rem] flex-col !items-start !gap-0">
                  <span className="block max-w-full truncate">{o.label}</span>
                  <span className="block text-sm font-normal tabular-nums">{peso(orderTotal(o))}</span>
                </Choice>
              ))}
              {expert && (
                <button onClick={() => setActiveId(uid())} aria-pressed={!active}
                  className={`flex min-h-14 shrink-0 items-center gap-1 rounded-xl border-2 border-dashed px-3 font-bold ${!active ? 'border-brand bg-brand-soft text-brand-ink' : 'border-line-strong bg-surface'}`}>
                  <Plus className="size-5" aria-hidden /> {t('orders.add')}
                </button>
              )}
              {expert && <Button variant="secondary" className="!px-3" onClick={() => setPopup('rename')}><PencilLine className="size-5" aria-hidden /> {t('orders.rename')}</Button>}
            </div>
          )}
          <div className="mb-3 flex gap-2">
            <SearchInput ref={searchBox} icon={Search} placeholder={wide ? t('sell.searchKey') : t('sell.search')} aria-label={t('sell.search')} value={search} onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') onSearchEnter() }} />
            {advanced && wide && categories.length > 0 && (
              <select className={`${inputClass} !w-56 shrink-0`} aria-label={t('products.category')} value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">{t('products.allCategories')}</option>
                {categories.map((c) => <option key={c}>{c}</option>)}
              </select>
            )}
            {advanced && <Button variant="secondary" className="shrink-0" onClick={() => setPopup('scan')}><ScanBarcode className="size-6" aria-hidden /> {t('scan.scan')}</Button>}
          </div>

          {advanced && !wide && categories.length > 0 && (
            <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
              {['', ...categories].map((c) => <Choice key={c || 'all'} on={category === c} className="shrink-0 !px-4" onClick={() => setCategory(c)}>{c || t('sell.all')}</Choice>)}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] lg:gap-3">
            <button onClick={() => setPopup('other')} className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line-strong p-2 hover:bg-sunken active:bg-sunken">
              <PencilLine className="size-8 text-muted" aria-hidden />
              <span className="text-center font-bold leading-tight">{t('sell.otherAmount')}</span>
            </button>
            {shown.slice(0, limit).map((p) => {
              const n = inCart.get(p.id) ?? 0
              const out = p.stock <= 0 && !p.notStocked
              return (
                <button key={p.id} onClick={() => tapProduct(p)} className={`relative flex flex-col rounded-xl border bg-surface p-2 text-left transition-colors hover:border-brand active:bg-sunken ${n ? 'border-brand ring-1 ring-brand' : 'border-line'}`}>
                  <ProductImage photo={p.photo} name={p.name} className={out ? 'opacity-50' : ''} />
                  <span className="mt-1.5 line-clamp-2 font-bold leading-tight">{p.name}</span>
                  <span className="mt-auto pt-1 text-lg font-bold text-brand-ink">{peso(p.units[0].price)}{p.units.length > 1 && '+'}{p.weighed && <span className="text-sm font-normal text-muted"> / {p.units[0].name}</span>}</span>
                  {advanced && !p.notStocked && !out && <span className="text-sm text-muted">{t('sell.left', { stock: fmtQty(p.stock) })}</span>}
                  {out && <span className="absolute left-1 top-1 rounded-md bg-danger px-2 text-sm font-bold text-white">{t('sell.out')}</span>}
                  {n > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-9 min-w-9 items-center justify-center rounded-full bg-accent px-2 text-lg font-bold text-[#14231c] ring-2 ring-surface">{fmtQty(n)}</span>}
                </button>
              )
            })}
          </div>
          <ShowMore more={more} left={left} />
          {loaded && products.length === 0 && <Empty icon={Package}>{t('sell.noProducts')}</Empty>}
          {products.length > 0 && shown.length === 0 && <Empty icon={Search}>{t('sell.noMatch')}</Empty>}
        </div>

        {/* Tablets and computers: the cart is always open beside the products, drawn as a paper receipt */}
        {wide && (
          <aside aria-label={cartTitle} className="receipt-paper sticky top-[5.75rem] w-[23rem] shrink-0">
            <div className="flex max-h-[calc(100vh-7rem)] supports-[height:1dvh]:max-h-[calc(100dvh-7rem)] flex-col bg-surface p-4">
              {/* shrink-0: truncate hides overflow, which would let a long item list squeeze the heading */}
              <h2 className="shrink-0 truncate border-b-2 border-dashed border-line-strong pb-2 text-2xl font-bold">{cartTitle}</h2>
              {cart.length === 0 ? <Empty icon={ShoppingBasket}>{t('sell.cartEmpty')}</Empty> : (
                <>
                  <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">{cartLines}</div>
                  <div className="shrink-0">
                    {totals}
                    <Button className="my-2 w-full !min-h-16 text-2xl" onClick={() => setPopup('pay')}>{t('sell.pay')} {peso(total)} <kbd aria-hidden className="ml-1 rounded border border-white/50 px-1.5 text-sm font-normal">F9</kbd></Button>
                    {extraButtons}
                  </div>
                </>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Phones: sticky cart bar (the side panel above takes its place on wide screens) */}
      {!wide && cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-3xl gap-2">
            <Button variant="secondary" className="text-lg" onClick={() => setPopup('cart')}><ShoppingBasket className="size-6" aria-hidden /> {t('sell.items', { count })}</Button>
            <Button className="flex-1 !min-h-16 text-2xl" onClick={() => setPopup('pay')}>{t('sell.pay')} {peso(total)}</Button>
          </div>
        </div>
      )}

      {unitPick && <UnitPicker product={unitPick} onClose={() => setUnitPick(null)} onPick={(u) => addUnit(unitPick, u)} />}
      {weighing && <WeighPad product={weighing} onClose={() => setWeighing(null)} onAdd={(qty, amount) => add(weighing, weighing.units[0], qty, amount)} />}

      <Modal open={popup === 'cart' && !wide && cart.length > 0} onClose={closePopup} title={cartTitle}>
        {cartLines}
        <div className="mb-3">{totals}</div>
        {extraButtons}
        <Button className="mt-2 w-full text-xl" onClick={() => setPopup('pay')}>{t('sell.pay')}</Button>
      </Modal>

      {popup === 'rename' && <RenameOrder current={active?.label ?? ''} onClose={closePopup} onSave={async (name) => {
        await renameOrder(orderId, name)
        if (orderId !== activeId) setActiveId(orderId)
        closePopup()
        toast(t('orders.renamed', { label: name.trim() }))
      }} />}

      {qtyLine && <QtyPad line={qtyLine} decimals={isWeighed(qtyLine)} onClose={() => setQtyKey('')} onSet={(n) => setQty(qtyLine.key, () => n)} />}
      {popup === 'discount' && <DiscountPad subtotal={subtotal} current={active?.discount} onClose={closePopup} onSet={saveDiscount} />}

      {popup === 'other' && <OtherAmount onClose={closePopup} onAdd={(amount, note) => {
        editCart((c) => [...c, { key: uid(), productId: null, name: note || t('sell.otherAmount'), unitName: '-', factor: 1, qty: 1, price: amount, cost: 0 }])
        closePopup()
      }} />}

      {popup === 'pay' && cart.length > 0 && <PayModal total={total} onClose={closePopup} onFinish={finish} />}
      {popup === 'scan' && <BarcodeScanner onCode={scan} onClose={closePopup} />}

      {unknownCode && <AssignBarcode code={unknownCode} products={products} onClose={() => setUnknownCode('')} onPick={async (p, u) => {
        await assignBarcode(p.id, u.id, unknownCode)
        addUnit(p, u)
        setUnknownCode('')
        toast(t('scan.saved', { name: u.id === p.units[0].id ? p.name : `${p.name} (${u.name})` }), () => removeBarcode(p.id, unknownCode))
      }} />}
    </Page>
  )
}
