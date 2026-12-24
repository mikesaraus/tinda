import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Banknote, BookUser, Check, CreditCard, Keyboard, RotateCcw, Smartphone, Split, type LucideIcon } from 'lucide-react'
import type { Customer, PaymentMethod, PaymentPart } from '../../lib/db'
import { peso, toCentavos } from '../../lib/money'
import { PAYMENT_METHODS } from '../../lib/order'
import { useSettings } from '../../lib/settings'
import { CustomerPicker } from '../CustomerPicker'
import { AmountDisplay, AmountPad, Button, Choice, Modal } from '../ui'

const BILLS = [20, 50, 100, 200, 500, 1000]
const ICONS: Record<PaymentMethod, LucideIcon> = { cash: Banknote, gcash: Smartphone, card: CreditCard, utang: BookUser }

export interface Payment { method: PaymentMethod; cash?: number; customer?: Customer; parts?: PaymentPart[] }

/** Mounted only while open. `onFinish` saves the sale. */
export function PayModal({ total, onClose, onFinish }: { total: number; onClose: () => void; onFinish: (p: Payment) => Promise<void> }) {
  const { t } = useTranslation()
  const { settings, advanced } = useSettings()
  const [method, setMethod] = useState<PaymentMethod | 'split'>('cash')
  const [received, setReceived] = useState(0) // centavos
  const [typing, setTyping] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const cash = typing ? toCentavos(typed) : received
  const change = cash - total

  const pay = async (p: Payment) => {
    if (saving.current) return // a ref, so two quick presses can't save the sale twice
    saving.current = true
    setBusy(true)
    try { await onFinish(p) } finally { saving.current = false; setBusy(false) }
  }
  const cashReady = !busy && !(cash > 0 && change < 0)

  // F9 opens this window from the Sell page, and finishes a cash payment here.
  const onF9 = () => { if (method === 'cash' && cashReady) void pay({ method: 'cash', cash: cash || total }) }
  const f9 = useRef(onF9)
  useEffect(() => { f9.current = onF9 })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'F9' && !e.repeat) { e.preventDefault(); f9.current() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const methods = PAYMENT_METHODS.filter((m) => m !== 'card' || advanced)
  return (
    <Modal open onClose={onClose} title={`${t('sell.total')}: ${peso(total)}`}>
      <div className={`mb-4 grid gap-2 ${advanced ? 'grid-cols-5' : 'grid-cols-3'}`}>
        {methods.map((m) => {
          const Icon = ICONS[m]
          return <Choice key={m} on={method === m} className="min-h-16 flex-col !gap-0.5 !px-1" onClick={() => setMethod(m)}><Icon className="size-6" aria-hidden />{t(`pay.${m}`)}</Choice>
        })}
        {advanced && <Choice on={method === 'split'} className="min-h-16 flex-col !gap-0.5 !px-1" onClick={() => setMethod('split')}><Split className="size-6" aria-hidden />{t('pay.split')}</Choice>}
      </div>

      {method === 'cash' && (
        <>
          {typing ? (
            <>
              <AmountDisplay value={typed} label={t('pay.received')} />
              <AmountPad value={typed} onChange={setTyped} />
            </>
          ) : (
            <>
              <div className="mb-2 flex items-baseline justify-between text-lg"><span className="font-bold">{t('pay.received')}</span> <b className="text-2xl">{peso(received)}</b></div>
              <div className="mb-2 grid grid-cols-3 gap-2">
                {BILLS.map((b) => <Button key={b} variant="secondary" className="!px-1 text-2xl" onClick={() => setReceived((r) => r + b * 100)}>₱{b}</Button>)}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Button variant="secondary" className="!px-2" onClick={() => setReceived(total)}><Check className="size-5" aria-hidden /> {t('pay.exact')}</Button>
                <Button variant="secondary" className="!px-2" onClick={() => { setTyping(true); setTyped('') }}><Keyboard className="size-5" aria-hidden /> {t('pay.type')}</Button>
                <Button variant="secondary" className="!px-2" onClick={() => setReceived(0)}><RotateCcw className="size-5" aria-hidden /> {t('pay.reset')}</Button>
              </div>
            </>
          )}
          <div className={`my-3 rounded-2xl p-3 text-center ${change >= 0 && cash > 0 ? 'bg-brand-soft text-brand-ink' : 'bg-sunken'}`}>
            <div className="text-lg font-bold">{t('pay.change')}</div>
            <div className="text-6xl font-bold leading-tight">{cash > 0 && change >= 0 ? peso(change) : '—'}</div>
            {cash > 0 && change < 0 && <div className="text-lg font-bold text-danger-ink">{t('pay.short', { amount: peso(-change) })}</div>}
          </div>
          <Button className="w-full text-2xl" disabled={!cashReady} onClick={() => pay({ method: 'cash', cash: cash || total })}><Check className="size-6" aria-hidden /> {t('pay.done')}</Button>
        </>
      )}

      {method === 'gcash' && (
        <>
          {settings.gcashQr ? <img src={settings.gcashQr} alt="GCash QR" className="mx-auto mb-2 max-h-80 rounded-xl" /> : <p className="mb-3 rounded-xl bg-sunken p-3">{t('pay.noQr')}</p>}
          {settings.gcashName && <p className="mb-3 text-center text-lg font-bold">{settings.gcashName}</p>}
          <p className="mb-3 text-center text-lg">{t('pay.gcashCheck', { amount: peso(total) })}</p>
          <Button className="w-full text-2xl" disabled={busy} onClick={() => pay({ method: 'gcash' })}><Check className="size-6" aria-hidden /> {t('pay.paid')}</Button>
        </>
      )}

      {method === 'card' && (
        <>
          <p className="mb-3 rounded-xl bg-sunken p-3 text-lg">{t('pay.cardCheck', { amount: peso(total) })}</p>
          <Button className="w-full text-2xl" disabled={busy} onClick={() => pay({ method: 'card' })}><Check className="size-6" aria-hidden /> {t('pay.paid')}</Button>
        </>
      )}

      {method === 'utang' && <CustomerPicker busy={busy} onPick={(customer) => pay({ method: 'utang', customer })} />}
      {method === 'split' && <SplitPay total={total} busy={busy} onPay={pay} />}
    </Modal>
  )
}

/** Part cash, part GCash, part card, the rest on utang: type each amount until nothing is left. */
function SplitPay({ total, busy, onPay }: { total: number; busy: boolean; onPay: (p: Payment) => void }) {
  const { t } = useTranslation()
  const [amounts, setAmounts] = useState<Record<PaymentMethod, string>>({ cash: '', gcash: '', card: '', utang: '' })
  const [active, setActive] = useState<PaymentMethod>('cash')
  const [picking, setPicking] = useState(false)
  const parts = PAYMENT_METHODS.map((method) => ({ method, amount: toCentavos(amounts[method]) })).filter((p) => p.amount > 0)
  const left = total - parts.reduce((s, p) => s + p.amount, 0)
  const main = [...parts].sort((a, b) => b.amount - a.amount)[0]?.method ?? 'cash'

  if (picking) return <><p className="mb-2 text-lg font-bold">{t('pay.whoOwes', { amount: peso(toCentavos(amounts.utang)) })}</p><CustomerPicker busy={busy} onPick={(customer) => onPay({ method: main, parts, customer })} /></>
  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-2">
        {PAYMENT_METHODS.map((m) => {
          const Icon = ICONS[m]
          return (
            <button key={m} type="button" aria-pressed={active === m} onClick={() => setActive(m)} className={`flex min-h-14 items-center gap-2 rounded-xl border-2 px-3 ${active === m ? 'border-brand bg-brand-soft' : 'border-line'}`}>
              <Icon className="size-5 shrink-0" aria-hidden /><span className="flex-1 text-left font-bold">{t(`pay.${m}`)}</span><span className="tabular-nums">{peso(toCentavos(amounts[m]))}</span>
            </button>
          )
        })}
      </div>
      <Button variant="secondary" className="mb-2 w-full" disabled={left <= 0} onClick={() => setAmounts({ ...amounts, [active]: String((toCentavos(amounts[active]) + left) / 100) })}>
        {t('pay.fillRest', { method: t(`pay.${active}`), amount: peso(Math.max(0, left)) })}
      </Button>
      <AmountPad value={amounts[active]} onChange={(v) => setAmounts({ ...amounts, [active]: v })} />
      <p className={`my-3 text-center text-xl font-bold ${left < 0 ? 'text-danger-ink' : ''}`}>{left < 0 ? t('pay.over', { amount: peso(-left) }) : t('pay.left', { amount: peso(left) })}</p>
      <Button className="w-full text-2xl" disabled={busy || left !== 0} onClick={() => (toCentavos(amounts.utang) > 0 ? setPicking(true) : onPay({ method: main, parts }))}><Check className="size-6" aria-hidden /> {t('pay.done')}</Button>
    </>
  )
}
