import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { BarChart3, BookUser, Boxes, CalendarClock, ChevronRight, Lock, Package, PackagePlus, ReceiptText, Save, Settings as SettingsIcon, ShoppingCart, TriangleAlert, type LucideIcon } from 'lucide-react'
import { db } from '../lib/db'
import { peso } from '../lib/money'
import { lastBackupAt } from '../lib/backup'
import { buttonClass } from '../lib/buttonClass'
import { useSettings } from '../lib/settings'
import { expiresSoon } from '../lib/expiry'
import { isLow } from '../lib/stock'
import { salesOverTime, summarize } from '../lib/summary'
import { useToday } from '../lib/useToday'
import { BarChart } from '../components/BarChart'
import { Card, Notice, Page } from '../components/ui'

const DAY = 86_400_000

function Tile({ to, icon: Icon, label }: { to: string; icon: LucideIcon; label: string }) {
  return (
    <Link to={to} className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-surface p-3 text-center text-lg font-bold leading-tight hover:border-brand active:bg-sunken">
      <Icon className="size-8 text-brand-ink" strokeWidth={1.75} aria-hidden /> {label}
    </Link>
  )
}

function Alert({ to, icon, tone, children }: { to: string; icon: LucideIcon; tone: 'warn' | 'info' | 'good'; children: string }) {
  return (
    <Link to={to} className="block">
      <Notice tone={tone} icon={icon} className="min-h-14 text-lg"><span className="flex items-center justify-between gap-2">{children}<ChevronRight className="size-6 shrink-0" aria-hidden /></span></Notice>
    </Link>
  )
}

export default function Home() {
  const { t } = useTranslation()
  const { settings, advanced, unlocked } = useSettings()
  const today = useToday()

  const stats = useLiveQuery(async () => {
    const [day, customers, products] = await Promise.all([
      summarize(today, Infinity),
      db.customers.filter((c) => !c.archived).toArray(),
      db.products.filter((p) => !p.archived).toArray(),
    ])
    return {
      ...day,
      utang: customers.reduce((s, c) => s + Math.max(0, c.balance), 0),
      lowStock: products.filter(isLow).length,
      expiring: products.filter((p) => expiresSoon(p)).length,
      hasProducts: products.length > 0,
      needsBackup: products.length > 0 && Date.now() - lastBackupAt() > 7 * DAY,
    }
  }, [today])
  const from = today - 6 * DAY
  const week = useLiveQuery(async () => (advanced && unlocked ? salesOverTime(await summarize(from, Infinity), from, Infinity) : []), [from, advanced, unlocked]) ?? []

  return (
    <Page title={settings.storeName} back={false} wide nav
      right={<Link to="/settings" className={buttonClass('secondary', 'shrink-0 !px-4 lg:!hidden')}><SettingsIcon className="size-5" aria-hidden /> {t('nav.settings')}</Link>}>
      <div className="grid gap-3 lg:grid-cols-3 lg:items-start lg:gap-5">
        <div className="grid gap-3 lg:col-span-2 lg:gap-5">
          <Card>
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              <div className="col-span-2 sm:col-span-1">
                <div className="font-bold text-muted">{t('home.salesToday')}</div>
                <div className="text-4xl font-bold text-brand-ink">{peso(stats?.total ?? 0)}</div>
                <div className="text-muted">{t('home.transactions', { count: stats?.count ?? 0 })}</div>
              </div>
              <div>
                <div className="font-bold text-muted">{t('home.profitToday')}</div>
                {!unlocked ? (
                  // Helpers can sell, but profit is for the owner.
                  <Link to="/report" className="inline-flex min-h-14 items-center gap-1 font-bold text-muted underline"><Lock className="size-4" aria-hidden /> {t('home.ownerOnly')}</Link>
                ) : stats && stats.count > 0 && !stats.known ? (
                  <>
                    <div className="text-3xl font-bold">—</div>
                    <Link to="/products" className="flex min-h-14 items-center text-sm font-bold text-accent-ink underline">{t('home.noCostYet')}</Link>
                  </>
                ) : (
                  <div className="text-3xl font-bold">{peso(stats?.profit ?? 0)}</div>
                )}
              </div>
              <div>
                <span className="block font-bold text-muted">{t('home.unpaidUtang')}</span>
                <span className="text-3xl font-bold text-danger-ink">{peso(stats?.utang ?? 0)}</span>
              </div>
              {unlocked && stats?.known && stats.noCostSales > 0 && (
                <Link to="/products" className="col-span-full flex min-h-14 items-center text-sm font-bold text-accent-ink underline">{t('home.noCostNote', { amount: peso(stats.noCostSales) })}</Link>
              )}
            </div>
          </Card>

          <Link to="/sell" className={buttonClass('primary', '!min-h-24 w-full !rounded-2xl !text-3xl')}><ShoppingCart className="size-9" aria-hidden /> {t('nav.sell')}</Link>

          {week.length > 0 && week.some((d) => d.value > 0) && (
            <Card title={t('home.week')}>
              <BarChart title={t('home.week')} bars={week.map((d) => ({ value: d.value, label: new Date(d.at).toLocaleDateString(undefined, { weekday: 'short' }), long: new Date(d.at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) }))} />
            </Card>
          )}
        </div>

        <div className="grid gap-3">
          {!!stats?.lowStock && <Alert to="/products?low=1" icon={TriangleAlert} tone="warn">{t('home.lowStock', { count: stats.lowStock })}</Alert>}
          {!!stats?.expiring && <Alert to="/products?exp=1" icon={CalendarClock} tone="warn">{t('home.expiring', { count: stats.expiring })}</Alert>}
          {stats?.needsBackup && <Alert to="/settings" icon={Save} tone="info">{t('home.backupReminder')}</Alert>}
          {stats && !stats.hasProducts && <Alert to="/products" icon={PackagePlus} tone="good">{t('home.welcome')}</Alert>}
          <div className="grid grid-cols-2 gap-3">
            <Tile to="/utang" icon={BookUser} label={t('nav.utang')} />
            <Tile to="/products" icon={Package} label={t('nav.products')} />
            {advanced && <Tile to="/inventory" icon={Boxes} label={t('nav.inventory')} />}
            {advanced && <Tile to="/sales" icon={ReceiptText} label={t('nav.sales')} />}
            <Link to="/report" className="col-span-2 flex min-h-16 items-center justify-center gap-3 rounded-2xl border border-line bg-surface p-3 text-lg font-bold hover:border-brand active:bg-sunken">
              <BarChart3 className="size-7 text-brand-ink" strokeWidth={1.75} aria-hidden /> {t('nav.report')}
            </Link>
          </div>
        </div>
      </div>
    </Page>
  )
}
