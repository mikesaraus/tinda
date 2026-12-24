import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Check, Download, FolderOpen, ImageUp, KeyRound, Lock, Moon, Plus, Save, Sun, SunMoon, Trash2, UserRound, X } from 'lucide-react'
import { db, type Staff } from '../lib/db'
import { archiveStaff, saveStaff } from '../lib/actions'
import { exportBackup, exportProductsCsv, exportSalesCsv, importBackup, lastBackupAt } from '../lib/backup'
import { buttonClass } from '../lib/buttonClass'
import { resizeKeepAspect } from '../lib/photo'
import { TEXT_SIZES, TEXT_SIZE_PX, useSettings, type Settings as SettingsData, type Theme } from '../lib/settings'
import { Button, Card, CheckRow, Choice, Field, Modal, Page, PinGate, RemovedSection, inputClass } from '../components/ui'
import { useToast } from '../lib/toast'
import { ImportProducts } from '../components/ImportProducts'
import { StarterProducts } from '../components/StarterProducts'

export default function Settings() {
  const { unlocked, unlock } = useSettings()
  return <PinGate unlocked={unlocked} onUnlock={unlock}><SettingsBody /></PinGate>
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => <Card title={title} className="mb-4 break-inside-avoid">{children}</Card>

/** A setting with a few choices, each with a short explanation. */
function Option({ on, onClick, title, detail, style, detailStyle }: { on: boolean; onClick: () => void; title: string; detail: string; style?: React.CSSProperties; detailStyle?: React.CSSProperties }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={`flex min-h-14 items-center gap-3 rounded-xl border-2 px-4 py-2 text-left ${on ? 'border-brand bg-brand-soft' : 'border-line hover:border-line-strong'}`}>
      <span className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-brand bg-brand text-white' : 'border-line-strong'}`} aria-hidden>{on && <Check className="size-4" strokeWidth={3} />}</span>
      <span><span className="block text-lg font-bold leading-tight" style={style}>{title}</span><span className="block text-sm text-muted" style={detailStyle}>{detail}</span></span>
    </button>
  )
}

const THEMES: [Theme, typeof Sun][] = [['light', Sun], ['dark', Moon], ['auto', SunMoon]]

function SettingsBody() {
  const { t } = useTranslation()
  const { settings, update, lock, advanced, cashier, setCashier } = useSettings()
  const toast = useToast()
  const [newPin, setNewPin] = useState('')
  const [, force] = useState(0)
  const last = lastBackupAt()

  const restore = async (file: File) => {
    if (!window.confirm(t('settings.restoreConfirm'))) return
    const before: SettingsData = settings
    try {
      const { settings: saved, undo } = await importBackup(file)
      update(saved)
      if (cashier && !(await db.staff.get(cashier.id))) setCashier(undefined) // or sales would go on under a name that is gone
      toast(t('settings.restoreDone'), async () => { await undo(); update(before) })
    } catch {
      toast(t('settings.restoreFailed'))
    }
  }

  return (
    <Page title={t('nav.settings')} wide nav>
      <div className="lg:columns-2 lg:gap-5">
        <Section title={t('settings.store')}>
          <Field label={t('settings.storeName')}>
            <input className={inputClass} value={settings.storeName} onChange={(e) => update({ storeName: e.target.value })} />
          </Field>
          <span className="mb-1 block font-bold">{t('settings.language')}</span>
          <div className="grid grid-cols-2 gap-2">
            {(['en', 'fil'] as const).map((l) => <Choice key={l} on={settings.lang === l} onClick={() => update({ lang: l })}>{l === 'en' ? 'English' : 'Filipino'}</Choice>)}
          </div>
        </Section>

        <Section title={t('settings.mode')}>
          <div className="grid gap-2">
            {(['simple', 'advanced', 'expert'] as const).map((m) => <Option key={m} on={settings.mode === m} onClick={() => update({ mode: m })} title={t(`settings.${m}`)} detail={t(`settings.${m}Desc`)} />)}
          </div>
        </Section>

        <Section title={t('settings.textSize')}>
          <p className="mb-3 text-muted">{t('settings.textSizeHint')}</p>
          <div className="grid gap-2">
            {/* Each choice is drawn in its own size (px, not rem), so the owner sees what they get. */}
            {TEXT_SIZES.map((size) => <Option key={size} on={settings.textSize === size} onClick={() => update({ textSize: size })} title={t(`settings.${size}`)} detail={t(`settings.${size}Desc`)} style={{ fontSize: TEXT_SIZE_PX[size] * 1.125 }} detailStyle={{ fontSize: TEXT_SIZE_PX[size] * 0.875 }} />)}
          </div>
          <span className="mb-1 mt-4 block font-bold">{t('settings.theme')}</span>
          <div className="grid grid-cols-3 gap-2">
            {THEMES.map(([theme, Icon]) => <Choice key={theme} on={settings.theme === theme} onClick={() => update({ theme })}><Icon className="size-5" aria-hidden /> {t(`settings.${theme}`)}</Choice>)}
          </div>
        </Section>

        <Section title={t('settings.backup')}>
          <p className="mb-2">{last ? t('settings.lastBackup', { date: new Date(last).toLocaleString() }) : t('settings.neverBackedUp')}</p>
          <p className="mb-3 text-sm text-muted">{t('settings.backupHint')}</p>
          <div className="grid gap-2">
            <Button onClick={async () => { await exportBackup(); force((n) => n + 1); toast(t('settings.backupDone')) }}><Save className="size-5" aria-hidden /> {t('settings.saveBackup')}</Button>
            <label className={buttonClass('secondary')}>
              <FolderOpen className="size-5" aria-hidden /> {t('settings.restore')}
              <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void restore(f) }} />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" className="!px-3" onClick={exportSalesCsv}><Download className="size-5" aria-hidden /> {t('settings.salesCsv')}</Button>
              <Button variant="secondary" className="!px-3" onClick={exportProductsCsv}><Download className="size-5" aria-hidden /> {t('settings.productsCsv')}</Button>
            </div>
          </div>
        </Section>

        {advanced && <Section title={t('import.title')}><ImportProducts /></Section>}
        <Section title={t('products.starterTitle')}><StarterProducts /></Section>
        {advanced && <ReceiptSettings />}
        {advanced && <StockSettings />}

        <Section title={t('settings.gcash')}>
          <Field label={t('settings.gcashName')}>
            <input className={inputClass} value={settings.gcashName} onChange={(e) => update({ gcashName: e.target.value })} placeholder={t('settings.gcashPlaceholder')} />
          </Field>
          {settings.gcashQr && <img src={settings.gcashQr} alt="QR" className="mx-auto mb-2 max-h-56 rounded-xl" />}
          <div className="grid grid-cols-2 gap-2">
            <label className={buttonClass('secondary', '!px-3')}>
              <ImageUp className="size-5" aria-hidden /> {t('settings.uploadQr')}
              <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) update({ gcashQr: await resizeKeepAspect(f) }) }} />
            </label>
            {settings.gcashQr && <Button variant="ghost" onClick={() => update({ gcashQr: '' })}>{t('common.remove')}</Button>}
          </div>
        </Section>

        <Section title={t('settings.pin')}>
          <p className="mb-3 text-sm text-muted">{t('settings.pinHint')}</p>
          {settings.pin ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => { lock(); toast(t('settings.locked')) }}><Lock className="size-5" aria-hidden /> {t('settings.lockNow')}</Button>
              <Button variant="ghost" onClick={() => { const { pin } = settings; update({ pin: '' }); toast(t('settings.pinRemoved'), () => update({ pin })) }}>{t('settings.removePin')}</Button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input className={inputClass} inputMode="numeric" maxLength={6} aria-label={t('settings.pin')} placeholder={t('settings.pinPlaceholder')} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} />
              <Button className="shrink-0" disabled={newPin.length < 4} onClick={() => { update({ pin: newPin }); setNewPin(''); toast(t('settings.pinSet')) }}><KeyRound className="size-5" aria-hidden /> {t('settings.setPin')}</Button>
            </div>
          )}
        </Section>

        {advanced && <StaffSettings />}
        <p className="text-center text-sm text-muted">{t('settings.offlineNote')}</p>
      </div>
    </Page>
  )
}

function ReceiptSettings() {
  const { t } = useTranslation()
  const { settings, update } = useSettings()
  const [rate, setRate] = useState(String(settings.taxRate || 12))
  return (
    <Section title={t('settings.receipts')}>
      <Field label={t('settings.address')}><input className={inputClass} value={settings.address} onChange={(e) => update({ address: e.target.value })} /></Field>
      <Field label={t('settings.phone')}><input className={inputClass} inputMode="tel" value={settings.phone} onChange={(e) => update({ phone: e.target.value })} /></Field>
      <Field label={t('settings.receiptNote')}><input className={inputClass} value={settings.receiptNote} onChange={(e) => update({ receiptNote: e.target.value })} placeholder={t('settings.receiptNotePlaceholder')} /></Field>
      <span className="mb-1 block font-bold">{t('settings.paper')}</span>
      <div className="mb-3 grid grid-cols-2 gap-2">
        {([58, 80] as const).map((mm) => <Choice key={mm} on={settings.paper === mm} onClick={() => update({ paper: mm })}>{mm} mm</Choice>)}
      </div>
      <CheckRow checked={settings.taxRate > 0} onChange={(on) => update({ taxRate: on ? parseFloat(rate) || 12 : 0 })}>{t('settings.vat')}</CheckRow>
      {settings.taxRate > 0 && (
        <Field label={t('settings.vatRate')} hint={t('settings.vatHint')}>
          <input className={inputClass} inputMode="decimal" value={rate} onChange={(e) => { setRate(e.target.value); const n = parseFloat(e.target.value); if (n > 0 && n < 100) update({ taxRate: n }) }} />
        </Field>
      )}
    </Section>
  )
}

function StockSettings() {
  const { t } = useTranslation()
  const { settings, update } = useSettings()
  return (
    <Section title={t('nav.inventory')}>
      <span className="mb-1 block font-bold">{t('settings.costing')}</span>
      <div className="mb-4 grid gap-2">
        {(['latest', 'average'] as const).map((c) => <Option key={c} on={settings.costing === c} onClick={() => update({ costing: c })} title={t(`settings.cost_${c}`)} detail={t(`settings.cost_${c}Desc`)} />)}
      </div>
      <span className="mb-1 block font-bold">{t('settings.coverDays')}</span>
      <div className="grid grid-cols-4 gap-2">
        {[3, 7, 14, 30].map((d) => <Choice key={d} on={settings.coverDays === d} onClick={() => update({ coverDays: d })}>{t('settings.days', { count: d })}</Choice>)}
      </div>
    </Section>
  )
}

function StaffSettings() {
  const { t } = useTranslation()
  const toast = useToast()
  const [editing, setEditing] = useState<Staff | 'new' | null>(null)
  const all = useLiveQuery(() => db.staff.orderBy('name').toArray(), []) ?? []
  return (
    <Section title={t('staff.title')}>
      <p className="mb-3 text-sm text-muted">{t('staff.hint')}</p>
      <ul className="mb-2 grid gap-2">
        {all.filter((s) => !s.archived).map((s) => (
          <li key={s.id}><Button variant="secondary" className="w-full !justify-start" onClick={() => setEditing(s)}><UserRound className="size-5" aria-hidden /> <span className="flex-1 text-left">{s.name}</span>{s.pin && <span className="flex items-center gap-1 text-sm font-normal text-muted"><KeyRound className="size-4" aria-hidden /> PIN</span>}</Button></li>
        ))}
      </ul>
      <Button variant="secondary" className="w-full border-dashed" onClick={() => setEditing('new')}><Plus className="size-5" aria-hidden /> {t('staff.add')}</Button>
      <RemovedSection items={all.filter((s) => s.archived).map((s) => ({ id: s.id, label: s.name, onRestore: () => archiveStaff(s.id, false) }))} />
      {editing && <StaffForm staff={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onRemove={async (s) => { await archiveStaff(s.id); setEditing(null); toast(t('products.removed', { name: s.name }), () => archiveStaff(s.id, false)) }} />}
    </Section>
  )
}

function StaffForm({ staff, onClose, onRemove }: { staff?: Staff; onClose: () => void; onRemove: (s: Staff) => void }) {
  const { t } = useTranslation()
  const { cashier, setCashier } = useSettings()
  const [name, setName] = useState(staff?.name ?? '')
  const [pin, setPin] = useState(staff?.pin ?? '')
  const pinOk = pin === '' || pin.length >= 4
  return (
    <Modal open onClose={onClose} title={staff ? t('staff.edit') : t('staff.add')}>
      <Field label={t('staff.name')}><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label={t('staff.pin')} hint={t('staff.pinHint')}><input className={inputClass} inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder={t('settings.pinPlaceholder')} /></Field>
      <div className="flex gap-2">
        {staff && <Button variant="secondary" onClick={() => { if (cashier?.id === staff.id) setCashier(undefined); onRemove(staff) }}><Trash2 className="size-5" aria-hidden /> {t('common.remove')}</Button>}
        <Button className="flex-1 text-xl" disabled={!name.trim() || !pinOk} onClick={async () => { await saveStaff({ id: staff?.id, name, pin }); onClose() }}>{pinOk ? <Check className="size-6" aria-hidden /> : <X className="size-6" aria-hidden />} {t('common.save')}</Button>
      </div>
    </Modal>
  )
}
