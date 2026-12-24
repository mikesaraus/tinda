import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Check, Plus, Search, UserRound, X } from 'lucide-react'
import { db, type CartLine, type Discount, type Product, type ProductUnit, type Staff } from '../../lib/db'
import { peso, toCentavos } from '../../lib/money'
import { discountAmount } from '../../lib/order'
import { cleanQty, fmtQty, parseQty, roundQty } from '../../lib/qty'
import { useSettings } from '../../lib/settings'
import { matchesSearch } from '../../lib/stock'
import { AmountDisplay, AmountPad, Button, Choice, Modal, PinPrompt, ProductImage, SearchInput, inputClass } from '../ui'

/* The Sell page's small popups. Each is mounted only while open, so it always starts empty. */

function UnitButtons({ units, onPick }: { units: ProductUnit[]; onPick: (u: ProductUnit) => void }) {
  return (
    <div className="grid gap-2">
      {units.map((u) => (
        <Button key={u.id} variant="secondary" className="!justify-between text-2xl" onClick={() => onPick(u)}>
          <span>1 {u.name}</span><span className="text-brand-ink">{peso(u.price)}</span>
        </Button>
      ))}
    </div>
  )
}

/** Choose unit: pack vs piece (tingi) */
export function UnitPicker({ product, onClose, onPick }: { product: Product; onClose: () => void; onPick: (u: ProductUnit) => void }) {
  return <Modal open onClose={onClose} title={product.name}><UnitButtons units={product.units} onPick={onPick} /></Modal>
}

/** A barcode the store hasn't seen: pick the product (and unit) once, and it is remembered. */
export function AssignBarcode({ code, products, onPick, onClose }: { code: string; products: Product[]; onPick: (p: Product, u: ProductUnit) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Product | null>(null)
  const list = products
    .filter((p) => matchesSearch(p, q.trim().toLowerCase()))
    .sort((a, b) => Number(!!a.notStocked) - Number(!!b.notStocked) || a.name.localeCompare(b.name))
    .slice(0, 60)
  return (
    <Modal open onClose={onClose} title={t('scan.newTitle')}>
      <p className="mb-2 text-center text-2xl font-bold tracking-widest">{code}</p>
      {picked ? (
        <>
          <p className="mb-2 text-lg font-bold">{t('scan.whichUnit')}</p>
          <UnitButtons units={picked.units} onPick={(u) => onPick(picked, u)} />
        </>
      ) : (
        <>
          <p className="mb-2 text-lg">{t('scan.which')}</p>
          <SearchInput icon={Search} className="mb-2" placeholder={t('scan.search')} aria-label={t('scan.search')} value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="mb-3 grid max-h-72 gap-2 overflow-y-auto">
            {list.map((p) => (
              <button key={p.id} onClick={() => (p.units.length > 1 ? setPicked(p) : onPick(p, p.units[0]))} className="flex min-h-14 items-center gap-3 rounded-xl border border-line-strong p-2 text-left hover:bg-sunken active:bg-sunken">
                <ProductImage photo={p.photo} name={p.name} className="!w-12 shrink-0" />
                <span className="min-w-0 flex-1 text-lg font-bold">{p.name}</span>
              </button>
            ))}
          </div>
          <Button variant="warning" className="w-full" onClick={() => navigate(`/products/new?barcode=${code}`)}><Plus className="size-5" aria-hidden /> {t('scan.newProduct')}</Button>
        </>
      )}
    </Modal>
  )
}

export function RenameOrder({ current, onClose, onSave }: { current: string; onClose: () => void; onSave: (name: string) => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState(current)
  const picks = [1, 2, 3, 4, 5, 6].map((n) => t('orders.table', { n })).concat(t('orders.takeOut'))
  return (
    <Modal open onClose={onClose} title={t('orders.renameTitle')}>
      <div className="mb-3 grid grid-cols-3 gap-2">
        {picks.map((p) => <Button key={p} variant="secondary" className="!px-2" onClick={() => onSave(p)}>{p}</Button>)}
      </div>
      <input className={`${inputClass} mb-3`} placeholder={t('orders.namePlaceholder')} value={name} onChange={(e) => setName(e.target.value)}
        aria-label={t('orders.nameLabel')} onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) onSave(name) }} />
      <Button className="w-full text-xl" disabled={!name.trim()} onClick={() => onSave(name)}><Check className="size-6" aria-hidden /> {t('common.save')}</Button>
    </Modal>
  )
}

export function QtyPad({ line, decimals, onClose, onSet }: { line: CartLine; decimals: boolean; onClose: () => void; onSet: (qty: number) => void }) {
  const { t } = useTranslation()
  const [value, setValue] = useState('') // starts empty, so typing 20 doesn't become 120
  const qty = value === '' ? line.qty : parseQty(value, decimals)
  return (
    <Modal open onClose={onClose} title={t('sell.qtyTitle')}>
      <div className="mb-3 rounded-xl bg-sunken p-3">
        <div className="font-bold">{line.name}</div>
        <div className="flex items-baseline justify-between gap-2">
          <span className={`text-5xl font-bold ${value === '' ? 'text-muted' : ''}`} data-testid="qty-value">{value.endsWith('.') ? value : fmtQty(qty)}</span>
          <span className="text-right text-lg text-muted">× {peso(line.price)} = <b className="text-ink">{peso(Math.round(qty * line.price))}</b></span>
        </div>
      </div>
      <AmountPad allowDecimal={decimals} places={3} value={value} onChange={(v) => setValue(cleanQty(v.slice(0, 7), decimals))} />
      <Button className="mt-3 w-full text-xl" disabled={value === ''} onClick={() => onSet(qty)}><Check className="size-6" aria-hidden /> {t('sell.qtyDone')}</Button>
    </Modal>
  )
}

/** Weighed products: type the weight from the scale, or the pesos worth the customer asked for ("₱50 of rice"). */
export function WeighPad({ product, onClose, onAdd }: { product: Product; onClose: () => void; onAdd: (qty: number, amount?: number) => void }) {
  const { t } = useTranslation()
  const [by, setBy] = useState<'weight' | 'peso'>('weight')
  const [value, setValue] = useState('')
  const unit = product.units[0]
  const qty = by === 'weight' ? parseQty(value, true) : roundQty(toCentavos(value) / unit.price)
  const amount = by === 'weight' ? Math.round(qty * unit.price) : toCentavos(value)
  const pick = (next: typeof by) => { setBy(next); setValue('') }
  return (
    <Modal open onClose={onClose} title={product.name}>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Choice on={by === 'weight'} onClick={() => pick('weight')}>{t('sell.byWeight', { unit: unit.name })}</Choice>
        <Choice on={by === 'peso'} onClick={() => pick('peso')}>{t('sell.byPeso')}</Choice>
      </div>
      <div className="mb-3 rounded-xl bg-sunken p-3 text-right">
        <div className="text-5xl font-bold">{by === 'weight' ? <>{value || '0'} <span className="text-2xl">{unit.name}</span></> : peso(amount)}</div>
        <div className="text-lg text-muted">{by === 'weight' ? peso(amount) : `${fmtQty(qty)} ${unit.name}`} ({peso(unit.price)} / {unit.name})</div>
      </div>
      <AmountPad places={by === 'weight' ? 3 : 2} value={value} onChange={setValue} />
      <Button className="mt-3 w-full text-xl" disabled={qty <= 0 || amount <= 0} onClick={() => onAdd(qty, by === 'peso' ? amount : undefined)}><Plus className="size-6" aria-hidden /> {t('sell.addToCart')}</Button>
    </Modal>
  )
}

export function OtherAmount({ onClose, onAdd }: { onClose: () => void; onAdd: (amount: number, note: string) => void }) {
  const { t } = useTranslation()
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  return (
    <Modal open onClose={onClose} title={t('sell.otherAmount')}>
      <input className={`${inputClass} mb-3`} placeholder={t('sell.otherNote')} aria-label={t('sell.otherNote')} value={note} onChange={(e) => setNote(e.target.value)} />
      <AmountDisplay value={value} />
      <AmountPad value={value} onChange={setValue} />
      <Button className="mt-3 w-full text-xl" disabled={!toCentavos(value)} onClick={() => onAdd(toCentavos(value), note.trim())}><Plus className="size-6" aria-hidden /> {t('sell.addToCart')}</Button>
    </Modal>
  )
}

/**
 * Take money off the whole order: a quick percent, Senior / PWD, or a typed percent or amount.
 * With an owner PIN set, helpers can give the Senior / PWD discount, and the others ask for the PIN.
 */
export function DiscountPad({ subtotal, current, onClose, onSet }: { subtotal: number; current?: Discount; onClose: () => void; onSet: (d: Discount | undefined) => void }) {
  const { t } = useTranslation()
  const { unlocked, unlock } = useSettings()
  const [type, setType] = useState<Discount['type']>('percent')
  const [value, setValue] = useState('')
  const n = type === 'percent' ? Math.min(100, parseFloat(value) || 0) : toCentavos(value)
  const typed: Discount = { type, value: n, label: type === 'percent' ? t('discount.percentLabel', { percent: n }) : undefined }
  const quick = [5, 10].map((p): Discount => ({ type: 'percent', value: p, label: t('discount.percentLabel', { percent: p }) }))
  const senior: Discount = { type: 'percent', value: 20, label: t('discount.senior') }
  const removeButton = current && <Button variant="secondary" onClick={() => onSet(undefined)}><X className="size-5" aria-hidden /> {t('discount.remove')}</Button>
  if (!unlocked) {
    return (
      <Modal open onClose={onClose} title={t('discount.title')}>
        <div className="mb-4 grid gap-2">
          <Button variant="secondary" className="text-lg" onClick={() => onSet(senior)}>{senior.label} (−{peso(discountAmount(subtotal, senior))})</Button>
          {removeButton}
        </div>
        <PinPrompt prompt={t('discount.pin')} onUnlock={unlock} />
      </Modal>
    )
  }
  quick.push(senior)
  return (
    <Modal open onClose={onClose} title={t('discount.title')}>
      <div className="mb-3 grid grid-cols-3 gap-2">
        {quick.map((d) => <Button key={d.label} variant="secondary" className="flex-col !gap-0 !px-1" onClick={() => onSet(d)}><span>{d.value === 20 ? t('discount.senior') : `${d.value}%`}</span><span className="text-sm font-normal text-muted">−{peso(discountAmount(subtotal, d))}</span></Button>)}
      </div>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Choice on={type === 'percent'} onClick={() => { setType('percent'); setValue('') }}>{t('discount.percent')}</Choice>
        <Choice on={type === 'amount'} onClick={() => { setType('amount'); setValue('') }}>{t('discount.amount')}</Choice>
      </div>
      <div className="mb-3 flex items-baseline justify-between gap-2 rounded-xl bg-sunken p-3">
        <span className="text-5xl font-bold">{type === 'percent' ? `${value || 0}%` : peso(n)}</span>
        <span className="text-lg text-muted">{t('discount.newTotal', { amount: peso(subtotal - discountAmount(subtotal, typed)) })}</span>
      </div>
      <AmountPad value={value} onChange={setValue} />
      <div className="mt-3 flex gap-2">
        {removeButton}
        <Button className="flex-1 text-xl" disabled={n <= 0} onClick={() => onSet(typed)}><Check className="size-6" aria-hidden /> {t('discount.apply')}</Button>
      </div>
    </Modal>
  )
}

/** Who is selling? Sales are saved under their name. A PIN is asked if they have one. */
export function CashierPicker({ staff, onClose }: { staff: Staff[]; onClose: () => void }) {
  const { t } = useTranslation()
  const { cashier, setCashier, settings, unlock } = useSettings()
  const [picked, setPicked] = useState<{ id: string; name: string; pin: string } | null>(null)
  const choose = (s: { id: string; name: string } | undefined) => { setCashier(s && { id: s.id, name: s.name }); onClose() }
  const owner = { id: '', name: t('staff.owner'), pin: settings.pin }
  const tap = (s: { id: string; name: string; pin: string }) => (s.pin ? setPicked(s) : choose(s.id ? s : undefined))
  return (
    <Modal open onClose={onClose} title={t('staff.who')}>
      {picked ? (
        <PinPrompt prompt={t('staff.pinFor', { name: picked.name })} onUnlock={(pin) => { const ok = picked.id ? pin === picked.pin : unlock(pin); if (ok) choose(picked.id ? picked : undefined); return ok }} />
      ) : (
        <div className="grid gap-2">
          {[owner, ...staff].map((s) => (
            <Choice key={s.id} on={(cashier?.id ?? '') === s.id} className="!justify-start text-lg" onClick={() => tap(s)}><UserRound className="size-5" aria-hidden /> {s.name}</Choice>
          ))}
        </div>
      )}
    </Modal>
  )
}

/** The person selling now, in the Sell header. Hidden in stores without staff. */
export function CashierButton() {
  const { t } = useTranslation()
  const { cashier, advanced } = useSettings()
  const [open, setOpen] = useState(false)
  const staff = useLiveQuery(() => db.staff.orderBy('name').filter((s) => !s.archived).toArray(), [])
  if (!advanced || !staff?.length) return null
  return (
    <>
      <Button variant="secondary" className="max-w-48 !px-3 sm:!px-4" onClick={() => setOpen(true)}><UserRound className="size-5 shrink-0" aria-hidden /> <span className="truncate">{cashier?.name ?? t('staff.owner')}</span></Button>
      {open && <CashierPicker staff={staff} onClose={() => setOpen(false)} />}
    </>
  )
}
