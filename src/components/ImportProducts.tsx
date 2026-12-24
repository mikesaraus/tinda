import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Download, FileUp, TriangleAlert } from 'lucide-react'
import { db } from '../lib/db'
import { applyImport, exportImportTemplate, planImport, type ImportPlan } from '../lib/backup'
import { buttonClass } from '../lib/buttonClass'
import { useToast } from '../lib/toast'
import { Button, CheckRow, Modal, Notice } from './ui'

/** Add or update many products from a spreadsheet (CSV). Shows what will change before anything does. */
export function ImportProducts() {
  const { t } = useTranslation()
  const toast = useToast()
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [setStock, setSetStock] = useState(false)

  const read = async (file: File) => {
    try {
      const next = planImport(await file.text(), await db.products.toArray())
      setSetStock(false)
      setPlan(next)
    } catch {
      toast(t('import.failed'))
    }
  }
  const apply = async () => {
    if (!plan) return
    const undo = await applyImport(plan, setStock)
    toast(t('import.done', { created: plan.create.length, updated: plan.update.length }), undo)
    setPlan(null)
  }
  const updatesStock = plan?.update.some((u) => plan.stock.has(u.after.id))

  return (
    <div>
      <p className="mb-3 text-muted">{t('import.hint')}</p>
      <div className="grid grid-cols-2 gap-2">
        <label className={buttonClass('secondary', '!px-3')}>
          <FileUp className="size-5" aria-hidden /> {t('import.choose')}
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f) }} />
        </label>
        <Button variant="secondary" className="!px-3" onClick={exportImportTemplate}><Download className="size-5" aria-hidden /> {t('import.template')}</Button>
      </div>
      {plan && (
        <Modal open onClose={() => setPlan(null)} title={t('import.title')}>
          <ul className="mb-3 grid gap-1 text-lg">
            <li><b>{plan.create.length}</b> {t('import.new')}</li>
            <li><b>{plan.update.length}</b> {t('import.updated')}</li>
          </ul>
          {plan.skipped.length > 0 && (
            <Notice tone="warn" icon={TriangleAlert} className="mb-3 !items-start">
              {t('import.skipped', { count: plan.skipped.length })}
              <ul className="mt-1 max-h-40 overflow-y-auto font-normal">
                {plan.skipped.map((s) => <li key={s.row}>{t('import.row', { row: s.row, name: s.name || '—' })}: {t(`import.reason.${s.reason}`)}</li>)}
              </ul>
            </Notice>
          )}
          {plan.badDates.length > 0 && (
            <Notice tone="warn" icon={TriangleAlert} className="mb-3 !items-start">
              {t('import.badDates')}
              <ul className="mt-1 max-h-40 overflow-y-auto font-normal">
                {plan.badDates.map((s) => <li key={s.row}>{t('import.row', { row: s.row, name: s.name })}</li>)}
              </ul>
            </Notice>
          )}
          {updatesStock && <CheckRow checked={setStock} onChange={setSetStock}>{t('import.setStock')}</CheckRow>}
          <Button className="mt-2 w-full text-xl" disabled={!plan.create.length && !plan.update.length} onClick={apply}><Check className="size-6" aria-hidden /> {t('import.apply')}</Button>
        </Modal>
      )}
    </div>
  )
}
