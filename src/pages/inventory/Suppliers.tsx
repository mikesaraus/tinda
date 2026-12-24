import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Check, Phone, Plus, Trash2, Users } from 'lucide-react'
import { db, type Supplier } from '../../lib/db'
import { archiveSupplier, saveSupplier } from '../../lib/inventory'
import { useSettings } from '../../lib/settings'
import { useToast } from '../../lib/toast'
import { Button, Empty, Field, Modal, Page, PinGate, RemovedSection, inputClass } from '../../components/ui'

export default function Suppliers() {
  const { unlocked, unlock } = useSettings()
  return <PinGate unlocked={unlocked} onUnlock={unlock}><SuppliersBody /></PinGate>
}

function SuppliersBody() {
  const { t } = useTranslation()
  const toast = useToast()
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null)
  const all = useLiveQuery(() => db.suppliers.orderBy('name').toArray(), [])
  const products = useLiveQuery(() => db.products.filter((p) => !p.archived && !!p.supplierId).toArray(), []) ?? []
  const list = (all ?? []).filter((s) => !s.archived)
  return (
    <Page title={t('suppliers.title')} wide right={<Button className="!px-4" onClick={() => setEditing('new')}><Plus className="size-5" aria-hidden /> {t('suppliers.add')}</Button>}>
      <ul className="grid gap-2 lg:grid-cols-2">
        {list.map((s) => (
          <li key={s.id}>
            <button onClick={() => setEditing(s)} className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-line bg-surface p-4 text-left hover:border-brand active:bg-sunken">
              <span className="min-w-0 flex-1"><b className="block break-words text-lg">{s.name}</b>{s.phone && <span className="flex items-center gap-1 text-muted"><Phone className="size-4" aria-hidden /> {s.phone}</span>}{s.note && <span className="block text-sm text-muted">{s.note}</span>}</span>
              <span className="text-muted">{t('suppliers.products', { count: products.filter((p) => p.supplierId === s.id).length })}</span>
            </button>
          </li>
        ))}
      </ul>
      {all && list.length === 0 && <Empty icon={Users}>{t('suppliers.empty')}</Empty>}
      <RemovedSection items={(all ?? []).filter((s) => s.archived).map((s) => ({ id: s.id, label: s.name, onRestore: async () => { await archiveSupplier(s.id, false); toast(t('common.restored', { name: s.name }), () => archiveSupplier(s.id)) } }))} />
      {editing && <SupplierForm supplier={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Page>
  )
}

export function SupplierForm({ supplier, onClose, onSaved }: { supplier?: Supplier; onClose: () => void; onSaved?: (id: string) => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [name, setName] = useState(supplier?.name ?? '')
  const [phone, setPhone] = useState(supplier?.phone ?? '')
  const [note, setNote] = useState(supplier?.note ?? '')
  return (
    <Modal open onClose={onClose} title={supplier ? t('suppliers.edit') : t('suppliers.add')}>
      <Field label={t('suppliers.name')}><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('suppliers.namePlaceholder')} /></Field>
      <Field label={t('utang.phone')}><input className={inputClass} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
      <Field label={t('suppliers.note')}><input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('suppliers.notePlaceholder')} /></Field>
      <div className="flex gap-2">
        {supplier && <Button variant="secondary" onClick={async () => { await archiveSupplier(supplier.id); toast(t('products.removed', { name: supplier.name }), () => archiveSupplier(supplier.id, false)); onClose() }}><Trash2 className="size-5" aria-hidden /> {t('common.remove')}</Button>}
        <Button className="flex-1 text-xl" disabled={!name.trim()} onClick={async () => { const id = await saveSupplier({ id: supplier?.id, name, phone, note }); onSaved?.(id); onClose() }}><Check className="size-6" aria-hidden /> {t('common.save')}</Button>
      </div>
    </Modal>
  )
}
