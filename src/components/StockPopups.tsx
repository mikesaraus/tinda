import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { db, OUT_REASONS, type OutReason, type Product, type ProductUnit } from '../lib/db'
import { restock, setStockCount, stockOut } from '../lib/inventory'
import { toCentavos } from '../lib/money'
import { cleanQty, fmtQty, parseQty, roundQty } from '../lib/qty'
import { useSettings } from '../lib/settings'
import { useToast } from '../lib/toast'
import { AmountPad, Button, Choice, Field, Modal, inputClass } from './ui'

/* Add stock, count stock and take out stock, for one product. Mounted only while open. */

/** Decimals are for weighed products in their base unit: you can add 12.5 kilos, but not 1.5 sacks. */
const allowsDecimals = (p: Product, u: ProductUnit) => !!p.weighed && u.factor === 1

function UnitChoice({ product, unit, onPick }: { product: Product; unit: ProductUnit; onPick: (u: ProductUnit) => void }) {
  if (product.units.length < 2) return null
  return <div className="mb-3 grid grid-cols-3 gap-2">{product.units.map((u) => <Choice key={u.id} on={unit.id === u.id} onClick={() => onPick(u)}>{u.name}</Choice>)}</div>
}

function QtyDisplay({ value, product, unit }: { value: string; product: Product; unit: ProductUnit }) {
  const n = parseQty(value, true)
  return (
    <div className="mb-3 rounded-xl bg-sunken p-3 text-center">
      <div className="text-5xl font-bold">{value || '0'} <span className="text-2xl">{unit.name}</span></div>
      {unit.factor > 1 && n > 0 && <div className="text-muted">= {fmtQty(roundQty(n * unit.factor))} {product.baseUnit}</div>}
    </div>
  )
}

export function RestockModal({ product, onClose, onSaved }: { product: Product; onClose: () => void; onSaved: () => Promise<void> }) {
  const { t } = useTranslation()
  const toast = useToast()
  const { advanced } = useSettings()
  const [unit, setUnit] = useState(product.units[product.units.length - 1]) // default to the biggest unit
  const [qty, setQty] = useState('')
  const [cost, setCost] = useState('')
  const [expiry, setExpiry] = useState('')
  const [supplierId, setSupplierId] = useState(product.supplierId ?? '')
  const suppliers = useLiveQuery(() => db.suppliers.orderBy('name').filter((s) => !s.archived).toArray(), []) ?? []
  const n = parseQty(qty, allowsDecimals(product, unit))

  return (
    <Modal open onClose={onClose} title={`${t('products.addStock')}: ${product.name}`}>
      <UnitChoice product={product} unit={unit} onPick={(u) => { setUnit(u); setQty('') }} />
      <QtyDisplay value={qty} product={product} unit={unit} />
      <AmountPad allowDecimal={allowsDecimals(product, unit)} places={3} value={qty} onChange={setQty} />
      <div className="mt-3">
        <Field label={t('products.restockCost', { unit: unit.name })} hint={t('products.restockCostHint')}>
          <input className={inputClass} inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0" />
        </Field>
      </div>
      {advanced && (
        <Field label={t('products.batchExpiry')}>
          <input type="date" className={inputClass} value={expiry} onChange={(e) => setExpiry(e.target.value)} />
        </Field>
      )}
      {advanced && suppliers.length > 0 && (
        <Field label={t('products.supplier')}>
          <select className={inputClass} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">{t('products.noSupplier')}</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
      )}
      <Button className="w-full shrink-0 text-xl" disabled={n <= 0} onClick={async () => {
        const undo = await restock(product.id, n, unit, { costPerUnit: toCentavos(cost) || undefined, expiry: expiry || undefined, supplierId: supplierId || undefined })
        toast(t('products.stockAdded', { qty: fmtQty(n), unit: unit.name }), async () => { await undo(); await onSaved() })
        await onSaved()
        onClose()
      }}><Check className="size-6" aria-hidden /> {t('common.save')}</Button>
    </Modal>
  )
}

export function CountModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [value, setValue] = useState('')
  return (
    <Modal open onClose={onClose} title={t('products.countStock')}>
      <p className="mb-2 text-lg">{t('products.countHint', { unit: product.baseUnit })}</p>
      <QtyDisplay value={value} product={product} unit={product.units[0]} />
      <AmountPad allowDecimal={!!product.weighed} places={3} value={value} onChange={(v) => setValue(cleanQty(v, !!product.weighed))} />
      <Button className="mt-3 w-full text-xl" disabled={value === ''} onClick={async () => {
        toast(t('products.countSaved'), await setStockCount(product.id, parseQty(value, !!product.weighed)))
        onClose()
      }}><Check className="size-6" aria-hidden /> {t('common.save')}</Button>
    </Modal>
  )
}

/** Stock that left without a sale. Kept apart from counts, so the owner can see what is being lost and why. */
export function StockOutModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [unit, setUnit] = useState(product.units[0])
  const [qty, setQty] = useState('')
  const [reason, setReason] = useState<OutReason>('damaged')
  const [note, setNote] = useState('')
  const n = parseQty(qty, allowsDecimals(product, unit))
  return (
    <Modal open onClose={onClose} title={`${t('stock.takeOut')}: ${product.name}`}>
      <p className="mb-1 font-bold">{t('stock.why')}</p>
      <div className="mb-3 grid grid-cols-2 gap-2">
        {OUT_REASONS.map((r) => <Choice key={r} on={reason === r} onClick={() => setReason(r)}>{t(`stock.reason.${r}`)}</Choice>)}
      </div>
      <UnitChoice product={product} unit={unit} onPick={(u) => { setUnit(u); setQty('') }} />
      <QtyDisplay value={qty} product={product} unit={unit} />
      <AmountPad allowDecimal={allowsDecimals(product, unit)} places={3} value={qty} onChange={setQty} />
      <input className={`${inputClass} my-3`} placeholder={t('stock.notePlaceholder')} aria-label={t('stock.notePlaceholder')} value={note} onChange={(e) => setNote(e.target.value)} />
      <Button className="w-full text-xl" disabled={n <= 0} onClick={async () => {
        const undo = await stockOut(product.id, n, unit, reason, note.trim())
        toast(t('stock.takenOut', { qty: fmtQty(n), unit: unit.name }), undo)
        onClose()
      }}><Check className="size-6" aria-hidden /> {t('common.save')}</Button>
    </Modal>
  )
}
