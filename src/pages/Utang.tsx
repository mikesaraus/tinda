import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { db, type Customer } from '../lib/db'
import { Banknote, Check, ChevronRight, MessageSquareText, PencilLine, Phone, Plus, Search, Share2, Trash2, Undo2, UserPlus, Users, BookUser } from 'lucide-react'
import { addCustomer, addManualUtang, archiveCustomer, deleteUtangEntry, recordPayment, updateCustomer } from '../lib/actions'
import { buttonClass } from '../lib/buttonClass'
import { peso, toCentavos } from '../lib/money'
import { fmtQty } from '../lib/qty'
import { useSettings } from '../lib/settings'
import { AmountDisplay, AmountPad, Button, Card, Empty, Field, Modal, Page, PinPrompt, RemovedSection, SearchInput, inputClass } from '../components/ui'
import { useToast } from '../lib/toast'

export function UtangList() {
  const { t } = useTranslation()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')

  const loaded = useLiveQuery(() => db.customers.toArray(), [])
  const all = loaded ?? []
  const customers = all.filter((c) => !c.archived)
  const removed = all.filter((c) => c.archived).sort((a, b) => a.name.localeCompare(b.name))
  const q = search.trim().toLowerCase()
  const list = customers.filter((c) => c.name.toLowerCase().includes(q)).sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name))
  const totalOwed = customers.reduce((s, c) => s + Math.max(0, c.balance), 0)

  return (
    <Page title={t('nav.utang')} wide nav>
      <Card className="mb-3">
        <div className="font-bold text-muted">{t('utang.totalOwed')}</div>
        <div className="text-4xl font-bold text-danger-ink">{peso(totalOwed)}</div>
      </Card>
      <div className="mb-3 flex gap-2">
        <SearchInput icon={Search} placeholder={t('utang.search')} aria-label={t('utang.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <Button onClick={() => { setName(search); setPhone(''); setAdding(true) }} className="shrink-0 !px-4"><UserPlus className="size-5" aria-hidden /> {t('utang.add')}</Button>
      </div>
      <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2 2xl:grid-cols-3">
        {list.map((c) => (
          <li key={c.id}>
            <Link to={`/utang/${c.id}`} className="flex min-h-16 items-center gap-3 rounded-xl border border-line bg-surface p-4 hover:border-brand active:bg-sunken">
              <span className="min-w-0 flex-1 break-words text-xl font-bold">{c.name}</span>
              {c.balance > 0 ? <span className="text-2xl font-bold tabular-nums text-danger-ink">{peso(c.balance)}</span>
                : <span className="flex items-center gap-1 text-lg font-bold text-brand-ink">{c.balance < 0 ? t('utang.credit', { amount: peso(-c.balance) }) : <><Check className="size-5" aria-hidden /> {t('utang.paidUp')}</>}</span>}
              <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {loaded && customers.length === 0 && <Empty icon={Users}>{t('utang.empty')}</Empty>}
      {customers.length > 0 && list.length === 0 && <Empty icon={Search}>{t('utang.noMatch')}</Empty>}
      <RemovedSection items={removed.map((c) => ({
        id: c.id,
        label: c.name,
        detail: c.balance > 0 ? `${t('utang.balance')}: ${peso(c.balance)}` : undefined,
        onRestore: async () => { await archiveCustomer(c.id, false); toast(t('common.restored', { name: c.name }), () => archiveCustomer(c.id)) },
      }))} />

      <Modal open={adding} onClose={() => setAdding(false)} title={t('utang.add')}>
        <Field label={t('utang.name')}><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label={t('utang.phone')}><input className={inputClass} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        <Button className="w-full text-xl" disabled={!name.trim()} onClick={async () => { await addCustomer(name, phone); setAdding(false); setSearch('') }}><Check className="size-6" aria-hidden /> {t('common.save')}</Button>
      </Modal>
    </Page>
  )
}

export function UtangDetail() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const toast = useToast()
  const [mode, setMode] = useState<'pay' | 'add' | null>(null)
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')

  const customer = useLiveQuery(() => db.customers.get(id), [id])
  const entries = useLiveQuery(() => db.utang.where('customerId').equals(id).reverse().sortBy('createdAt'), [id]) ?? []
  const sales = useLiveQuery(async () => {
    const ids = entries.map((e) => e.saleId).filter((x): x is string => !!x)
    const list = await db.sales.bulkGet(ids)
    return new Map(list.filter((s) => !!s).map((s) => [s.id, s]))
  }, [entries])

  if (!customer) return <Page title={t('nav.utang')}><p>…</p></Page>

  const open = (m: 'pay' | 'add') => { setValue(''); setNote(''); setMode(m) }
  const save = async () => {
    const amount = toCentavos(value)
    if (!amount) return
    const entryId = mode === 'pay' ? await recordPayment(customer.id, amount) : await addManualUtang(customer.id, amount, note.trim())
    setMode(null)
    toast(mode === 'pay' ? t('utang.paymentSaved', { amount: peso(amount) }) : t('utang.utangSaved', { amount: peso(amount) }), () => deleteUtangEntry(entryId))
  }

  const shareText = t('utang.reminder', { name: customer.name, amount: peso(customer.balance) })

  return (
    <Page title={customer.name}>
      <div className="mb-3 rounded-2xl border border-line bg-surface p-4 text-center">
        <div className="text-lg font-bold text-muted">{customer.balance < 0 ? t('utang.creditTitle') : t('utang.balance')}</div>
        <div className={`text-5xl font-bold ${customer.balance > 0 ? 'text-danger-ink' : 'text-brand-ink'}`}>{peso(Math.abs(customer.balance))}</div>
        {customer.phone && <div className="mt-1 flex items-center justify-center gap-1 text-muted"><Phone className="size-4" aria-hidden /> {customer.phone}</div>}
        <Button variant="secondary" className="mt-3" onClick={() => setEditing(true)}><PencilLine className="size-5" aria-hidden /> {t('utang.edit')}</Button>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Button className="text-xl" onClick={() => open('pay')}><Banknote className="size-6" aria-hidden /> {t('utang.pay')}</Button>
        <Button variant="warning" className="text-xl" onClick={() => open('add')}><Plus className="size-6" aria-hidden /> {t('utang.addUtang')}</Button>
      </div>
      {customer.balance > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-2">
          {customer.phone && <a href={`sms:${customer.phone}?body=${encodeURIComponent(shareText)}`} className={buttonClass('secondary')}><MessageSquareText className="size-5" aria-hidden /> {t('utang.sms')}</a>}
          {'share' in navigator && <Button variant="secondary" onClick={() => navigator.share({ text: shareText }).catch(() => {})}><Share2 className="size-5" aria-hidden /> {t('utang.share')}</Button>}
        </div>
      )}

      <h2 className="mb-2 text-xl font-bold">{t('utang.history')}</h2>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {entries.map((e) => {
          const sale = e.saleId ? sales?.get(e.saleId) : undefined
          return (
            <li key={e.id} className="flex items-start gap-3 p-3">
              {(() => { const Icon = { payment: Banknote, charge: BookUser, return: Undo2 }[e.type]; return <Icon className="mt-0.5 size-6 shrink-0 text-muted" aria-hidden /> })()}
              <div className="flex-1">
                <div className="font-bold">{e.type === 'payment' ? t('utang.paid') : e.type === 'return' ? t('utang.returned') : t('utang.charged')}</div>
                <div className="text-sm text-muted">{new Date(e.createdAt).toLocaleString()}</div>
                {sale && <div className="text-sm text-muted">{sale.items.map((i) => `${fmtQty(i.qty)}× ${i.name}`).join(', ')}</div>}
                {e.note && <div className="text-sm text-muted">{e.note}</div>}
              </div>
              <div className={`text-xl font-bold tabular-nums ${e.type === 'charge' ? 'text-danger-ink' : 'text-brand-ink'}`}>
                {e.type === 'charge' ? '+' : '−'}{peso(e.amount)}
              </div>
            </li>
          )
        })}
        {entries.length === 0 && <li className="p-3 text-muted">{t('utang.noHistory')}</li>}
      </ul>

      <Modal open={!!mode} onClose={() => setMode(null)} title={mode === 'pay' ? t('utang.pay') : t('utang.addUtang')}>
        {mode === 'add' && <input className={`${inputClass} mb-3`} placeholder={t('utang.notePlaceholder')} aria-label={t('utang.notePlaceholder')} value={note} onChange={(e) => setNote(e.target.value)} />}
        <AmountDisplay value={value} />
        {mode === 'pay' && customer.balance > 0 && (
          <Button variant="secondary" className="mb-2 w-full" onClick={() => setValue(String(customer.balance / 100))}>{t('utang.payAll', { amount: peso(customer.balance) })}</Button>
        )}
        <AmountPad value={value} onChange={setValue} />
        <Button className="mt-3 w-full text-xl" disabled={!toCentavos(value)} onClick={save}><Check className="size-6" aria-hidden /> {t('common.save')}</Button>
      </Modal>

      {editing && <EditCustomer customer={customer} onClose={() => setEditing(false)} />}
    </Page>
  )
}

/** Owner-only (asks for the PIN if one is set): fix name/phone or remove the customer (Undo, can be restored). */
function EditCustomer({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const { t } = useTranslation()
  const { unlocked, unlock } = useSettings()
  const toast = useToast()
  const navigate = useNavigate()
  const [name, setName] = useState(customer.name)
  const [phone, setPhone] = useState(customer.phone)

  return (
    <Modal open onClose={onClose} title={t('utang.editTitle')}>
      {!unlocked ? <PinPrompt onUnlock={unlock} /> : (
        <>
          <Field label={t('utang.name')}><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label={t('utang.phone')}><input className={inputClass} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Button className="mb-6 w-full text-xl" disabled={!name.trim()} onClick={async () => { await updateCustomer(customer.id, { name, phone }); onClose() }}><Check className="size-6" aria-hidden /> {t('common.save')}</Button>
          {customer.balance > 0 && <p className="mb-2 text-muted">{t('utang.removeNote', { name: customer.name, amount: peso(customer.balance) })}</p>}
          <Button variant="secondary" className="w-full" onClick={async () => {
            await archiveCustomer(customer.id)
            toast(t('utang.removed', { name: customer.name }), () => archiveCustomer(customer.id, false))
            navigate('/utang', { replace: true })
          }}><Trash2 className="size-5" aria-hidden /> {t('utang.removeCustomer')}</Button>
        </>
      )}
    </Modal>
  )
}
