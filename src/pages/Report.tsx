import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Banknote, Check, Home, Minus, PackagePlus, PencilLine, ReceiptText, Trash2, TriangleAlert } from 'lucide-react'
import { db, type Expense } from '../lib/db'
import { addExpense, setCountedCash, setOpeningCash } from '../lib/actions'
import { buttonClass } from '../lib/buttonClass'
import { dayKey, peso, toCentavos, toPesoString } from '../lib/money'
import { PAYMENT_METHODS } from '../lib/order'
import { fmtQty } from '../lib/qty'
import { useSettings } from '../lib/settings'
import { salesOverTime, summarize } from '../lib/summary'
import { useToday } from '../lib/useToday'
import { BarChart, RankList } from '../components/BarChart'
import { AmountDisplay, AmountPad, Badge, Button, Card, Choice, Field, Modal, Notice, Page, PinGate, inputClass } from '../components/ui'
import { useToast } from '../lib/toast'

const DAY = 86_400_000
type Period = 'today' | 'yesterday' | 'week' | 'month' | 'custom'

const fromKey = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d) }

function range(p: Period, today: number, custom: [string, string]): [number, number] {
  switch (p) {
    case 'today': return [today, today + DAY]
    case 'yesterday': return [today - DAY, today]
    case 'week': return [today - 6 * DAY, today + DAY]
    case 'month': return [today - 29 * DAY, today + DAY]
    case 'custom': {
      const [a, b] = [...custom].sort()
      const end = fromKey(b)
      end.setDate(end.getDate() + 1)
      return [fromKey(a).getTime(), end.getTime()]
    }
  }
}

export default function Report() {
  const { unlocked, unlock } = useSettings()
  return <PinGate unlocked={unlocked} onUnlock={unlock}><ReportBody /></PinGate>
}

function Stat({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <div className="text-muted">{label}</div>
      <div className={`text-2xl font-bold ${tone}`}>{value}</div>
    </div>
  )
}

function ReportBody() {
  const { t } = useTranslation()
  const { advanced, settings } = useSettings()
  const today = useToday()
  const [period, setPeriod] = useState<Period>('today')
  const [custom, setCustom] = useState<[string, string]>(() => [dayKey(today - 6 * DAY), dayKey(today)])
  const [from, to] = range(period, today, custom)
  const data = useLiveQuery(() => summarize(from, to), [from, to])

  const periods: [Period, string][] = [['today', t('report.today')], ['yesterday', t('report.yesterday')], ['week', t('report.week')], ['month', t('report.month')]]
  if (advanced) periods.push(['custom', t('report.custom')])
  const singleDay = to - from <= DAY
  const points = data ? salesOverTime(data, from, to) : []
  const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric' })
  const bars = points.map((p) => singleDay
    ? { value: p.value, label: time(p.at), long: time(p.at) }
    : { value: p.value, label: new Date(p.at).toLocaleDateString([], { month: 'numeric', day: 'numeric' }), long: new Date(p.at).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) })

  return (
    <Page title={t('nav.report')} wide nav right={advanced && <Link to="/sales" className={buttonClass('secondary', '!px-4')}><ReceiptText className="size-5" aria-hidden /> {t('nav.sales')}</Link>}>
      <div className={`mb-3 grid grid-cols-2 gap-2 ${advanced ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}>
        {periods.map(([p, label]) => <Choice key={p} on={period === p} onClick={() => setPeriod(p)} className={p === 'custom' ? 'max-sm:col-span-2' : ''}>{label}</Choice>)}
      </div>
      {period === 'custom' && (
        <div className="grid max-w-xl grid-cols-2 gap-2">
          <Field label={t('report.from')}><input type="date" className={inputClass} max={dayKey(today)} value={custom[0]} onChange={(e) => e.target.value && setCustom([e.target.value, custom[1]])} /></Field>
          <Field label={t('report.to')}><input type="date" className={inputClass} max={dayKey(today)} value={custom[1]} onChange={(e) => e.target.value && setCustom([custom[0], e.target.value])} /></Field>
        </div>
      )}

      {data && (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Stat label={t('report.sales')} value={peso(data.total)} tone="text-brand-ink" />
            <Stat label={t('report.profit')} value={data.count > 0 && !data.known ? '—' : peso(data.profit - data.spent)} />
            {PAYMENT_METHODS.filter((m) => m !== 'utang' && (m !== 'card' || advanced)).map((m) => <Stat key={m} label={t(`pay.${m}`)} value={peso(data.byMethod[m])} />)}
            <Stat label={t('report.newUtang')} value={peso(data.byMethod.utang)} tone="text-danger-ink" />
            <Stat label={t('report.utangCollected')} value={peso(data.collected)} />
            {advanced && <Stat label={t('report.average')} value={peso(data.average)} />}
          </div>
          <p className="mb-3 text-muted">{[
            t('home.transactions', { count: data.count }),
            data.spent > 0 && t('report.profitNote'),
            data.discounts > 0 && t('report.discounts', { amount: peso(data.discounts) }),
            data.refunded > 0 && t('report.returned', { amount: peso(data.refunded) }),
            (data.tax !== 0 || (settings.taxRate > 0 && data.count > 0)) && t('report.vat', { amount: peso(data.tax) }),
            data.stockLoss > 0 && t('report.stockLoss', { amount: peso(data.stockLoss) }),
          ].filter(Boolean).join('. ')}.</p>
          {data.count > 0 && !data.known && <Notice tone="warn" icon={TriangleAlert} className="mb-3">{t('home.noCostYet')}</Notice>}
          {data.known && data.noCostSales > 0 && <Notice tone="warn" icon={TriangleAlert} className="mb-3">{t('home.noCostNote', { amount: peso(data.noCostSales) })}</Notice>}

          <div className="grid gap-3 lg:grid-cols-2 lg:items-start lg:gap-5">
            <div className="grid gap-3 lg:gap-5">
              {bars.some((b) => b.value > 0) && bars.length > 1 && (
                <Card title={singleDay ? t('report.byHour') : t('report.byDay')}><BarChart title={singleDay ? t('report.byHour') : t('report.byDay')} bars={bars} /></Card>
              )}
              {advanced && <CashDrawer data={data} day={singleDay ? dayKey(from) : undefined} />}
            </div>
            <div className="grid gap-3 lg:gap-5">
              <Card title={t('report.topItems')}><RankList empty={t('report.noSales')} rows={data.byProduct.slice(0, 10).map((r) => ({ name: r.name, value: r.total, detail: `${fmtQty(r.qty)}×` }))} /></Card>
              {advanced && data.byCategory.length > 1 && <Card title={t('report.byCategory')}><RankList empty={t('report.noSales')} rows={data.byCategory.slice(0, 10).map((r) => ({ name: r.name || t('report.noCategory'), value: r.total }))} /></Card>}
              {data.byStaff.some((s) => s.name) && <Card title={t('report.byStaff')}><RankList empty={t('report.noSales')} rows={data.byStaff.map((s) => ({ name: `${s.name || t('staff.owner')} (${t('home.transactions', { count: s.count })})`, value: s.total }))} /></Card>}
            </div>
          </div>
        </>
      )}
    </Page>
  )
}

type Asking = Expense['type'] | 'opening' | 'counted'

/** Cash in and out. For a single day (`day`), also the opening cash and the count at closing time. */
function CashDrawer({ data, day }: { data: Awaited<ReturnType<typeof summarize>>; day?: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [asking, setAsking] = useState<Asking | null>(null)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const cashDay = useLiveQuery(() => (day ? db.cashDays.where('date').equals(day).first() : undefined), [day])
  const [from, to] = [data.from, data.to]
  const expenses = useLiveQuery(() => db.expenses.where('createdAt').between(from, to, true, false).reverse().sortBy('createdAt'), [from, to]) ?? []

  // Saving only a closing count makes a row with no opening cash: that still counts as "not set".
  const opening = cashDay && (cashDay.openingCash > 0 || cashDay.countedCash === undefined) ? cashDay.openingCash : undefined
  const expected = (opening ?? 0) + data.byMethod.cash + data.collected - data.spent - data.stockBought - data.ownerTook
  const counted = cashDay?.countedCash
  const diff = (counted ?? 0) - expected

  const ask = (a: Asking, value = '') => { setAmount(value); setNote(''); setAsking(a) }
  const titles: Record<Asking, string> = { opening: t('report.openingCash'), counted: t('report.countDrawer'), expense: t('report.addExpense'), owner_take: t('report.ownerTook'), stock: t('report.boughtStock') }
  const notes: Record<Expense['type'], string> = { expense: t('report.expenseNote'), owner_take: t('report.ownerNote'), stock: t('report.stockNote') }
  const save = async () => {
    const value = toCentavos(amount)
    setAsking(null)
    if (asking === 'opening' && day) {
      const before = await setOpeningCash(day, value)
      toast(t('report.openingSaved', { amount: peso(value) }), () => setOpeningCash(day, before))
    } else if (asking === 'counted' && day) {
      const before = await setCountedCash(day, value)
      toast(t('report.countSaved', { amount: peso(value) }), () => setCountedCash(day, before))
    } else if (asking && asking !== 'opening' && asking !== 'counted') {
      const e = await addExpense(asking, value, note.trim())
      toast(t('report.expenseSaved', { amount: peso(e.amount) }), () => db.expenses.delete(e.id))
    }
  }
  const remove = async (e: Expense) => { await db.expenses.delete(e.id); toast(t('report.expenseRemoved'), () => db.expenses.put(e)) }

  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <h2 className="mb-3 text-xl font-bold">{t('report.cashDrawer')}</h2>
      {day && (
        <div className="mb-1 flex items-center justify-between gap-2 border-b border-line pb-2">
          {opening === undefined ? (
            <Button variant="secondary" className="w-full" onClick={() => ask('opening')}><Banknote className="size-5" aria-hidden /> {t('report.setOpening')}</Button>
          ) : (
            <>
              <span className="text-lg">{t('report.openingCash')}</span>
              <span className="flex items-center gap-2">
                <span className="text-lg tabular-nums">{peso(opening)}</span>
                <Button variant="ghost" className="!px-3" onClick={() => ask('opening', toPesoString(opening))}><PencilLine className="size-5" aria-hidden /> {t('report.changeOpening')}</Button>
              </span>
            </>
          )}
        </div>
      )}
      <Row label={t('report.cashSales')} value={data.byMethod.cash} />
      <Row label={t('report.utangCollected')} value={data.collected} />
      <Row label={t('report.expenses')} value={-data.spent} />
      {data.stockBought > 0 && <Row label={t('report.boughtStock')} value={-data.stockBought} />}
      <Row label={t('report.ownerTook')} value={-data.ownerTook} />
      <div className="mt-2 flex justify-between gap-3 border-t border-line pt-2 text-xl font-bold">
        <span>{opening === undefined ? t('report.expectedCash') : t('report.expectedInDrawer')}</span>
        <span className="tabular-nums">{peso(expected)}</span>
      </div>
      {day && (counted === undefined ? (
        <Button variant="secondary" className="mt-3 w-full" onClick={() => ask('counted')}><Check className="size-5" aria-hidden /> {t('report.countDrawer')}</Button>
      ) : (
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-sunken p-3">
          <div className="flex-1"><div className="font-bold">{t('report.counted', { amount: peso(counted) })}</div>
            <Badge tone={diff === 0 ? 'good' : diff > 0 ? 'info' : 'bad'}>{diff === 0 ? t('report.exact') : diff > 0 ? t('report.overBy', { amount: peso(diff) }) : t('report.shortBy', { amount: peso(-diff) })}</Badge></div>
          <Button variant="ghost" className="!px-3" onClick={() => ask('counted', toPesoString(counted))}><PencilLine className="size-5" aria-hidden /> {t('report.recount')}</Button>
        </div>
      ))}
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Button variant="secondary" className="!px-2" onClick={() => ask('expense')}><Minus className="size-5" aria-hidden /> {t('report.addExpense')}</Button>
        <Button variant="secondary" className="!px-2" onClick={() => ask('stock')}><PackagePlus className="size-5" aria-hidden /> {t('report.boughtStock')}</Button>
        <Button variant="secondary" className="!px-2" onClick={() => ask('owner_take')}><Home className="size-5" aria-hidden /> {t('report.ownerTook')}</Button>
      </div>
      {expenses.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {expenses.map((e) => (
            <li key={e.id} className="flex items-center gap-2 py-1">
              <span className="min-w-0 flex-1"><span className="block truncate font-bold">{e.note || titles[e.type]}</span><span className="text-sm text-muted">{e.note && `${titles[e.type]}, `}{new Date(e.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></span>
              <span className="tabular-nums">{peso(e.amount)}</span>
              <Button variant="ghost" className="!px-3" aria-label={t('report.removeExpense', { name: e.note || titles[e.type] })} onClick={() => remove(e)}><Trash2 className="size-5" aria-hidden /></Button>
            </li>
          ))}
        </ul>
      )}

      <Modal open={!!asking} onClose={() => setAsking(null)} title={asking ? titles[asking] : ''}>
        {asking === 'opening' && <p className="mb-3 text-lg">{t('report.openingHint')}</p>}
        {asking === 'counted' && <p className="mb-3 text-lg">{t('report.countHint')}</p>}
        {asking === 'stock' && <p className="mb-3 text-lg">{t('report.stockHint')}</p>}
        {asking && asking !== 'opening' && asking !== 'counted' && <input className={`${inputClass} mb-3`} placeholder={notes[asking]} aria-label={notes[asking]} value={note} onChange={(e) => setNote(e.target.value)} />}
        <AmountDisplay value={amount} />
        <AmountPad value={amount} onChange={setAmount} />
        <Button className="mt-3 w-full text-xl" disabled={asking === 'counted' ? amount === '' : asking !== 'opening' && !toCentavos(amount)} onClick={save}><Check className="size-6" aria-hidden /> {t('common.save')}</Button>
      </Modal>
    </section>
  )
}

function Row({ label, value }: { label: string; value: number }) {
  return <div className="flex justify-between gap-3 py-1 text-lg"><span>{label}</span><span className="tabular-nums">{value < 0 ? `−${peso(-value)}` : peso(value)}</span></div>
}
