import { Link, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { CheckCheck, ClipboardList, FileInput, History, Truck, Users, type LucideIcon } from 'lucide-react'
import { db, OUT_REASONS, type Product } from '../../lib/db'
import { buttonClass } from '../../lib/buttonClass'
import { groupBy } from '../../lib/group'
import { createPurchase, onOrderByProduct, purchaseItem } from '../../lib/inventory'
import { peso } from '../../lib/money'
import { fmtQty } from '../../lib/qty'
import { useSettings } from '../../lib/settings'
import { SALES_WINDOW_DAYS, costValue, isLow, reorderFor, retailValue, soldByProduct, stockLabel } from '../../lib/stock'
import { useToday } from '../../lib/useToday'
import { RankList } from '../../components/BarChart'
import { Badge, Button, Card, Empty, Page, PinGate } from '../../components/ui'

const DAY = 86_400_000

export default function Inventory() {
  const { unlocked, unlock } = useSettings()
  return <PinGate unlocked={unlocked} onUnlock={unlock}><InventoryBody /></PinGate>
}

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <div className="text-muted">{label}</div>
      <div className="text-2xl font-bold">{value}</div>
      {detail && <div className="text-sm text-muted">{detail}</div>}
    </div>
  )
}

function Go({ to, icon: Icon, label, detail }: { to: string; icon: LucideIcon; label: string; detail?: string }) {
  return (
    <Link to={to} className={buttonClass('secondary', '!justify-start !gap-3 min-h-16 text-left')}>
      <Icon className="size-6 shrink-0 text-brand-ink" aria-hidden /><span>{label}{detail && <span className="block text-sm font-normal text-muted">{detail}</span>}</span>
    </Link>
  )
}

function InventoryBody() {
  const { t } = useTranslation()
  const { settings } = useSettings()
  const navigate = useNavigate()
  const today = useToday()

  const data = useLiveQuery(async () => {
    const [products, moves, purchases, suppliers, counting] = await Promise.all([
      db.products.filter((p) => !p.archived).toArray(),
      db.stockMoves.where('createdAt').aboveOrEqual(today - (SALES_WINDOW_DAYS - 1) * DAY).toArray(),
      db.purchases.toArray(),
      db.suppliers.toArray(),
      db.counts.where('status').equals('open').count(),
    ])
    const sold = soldByProduct(moves)
    const onOrder = onOrderByProduct(purchases)
    const stocked = products.filter((p) => !p.notStocked)
    const reorder = stocked.map((p) => reorderFor(p, sold.get(p.id) ?? 0, onOrder.get(p.id) ?? 0, settings.coverDays)).filter((r) => r.suggest > 0)
      .sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) || a.product.name.localeCompare(b.product.name))
    const out = moves.filter((m) => m.type === 'out')
    return {
      stocked, reorder, counting,
      suppliers: new Map(suppliers.map((s) => [s.id, s])),
      waiting: purchases.filter((o) => o.status === 'ordered').length,
      cost: stocked.reduce((s, p) => s + costValue(p), 0),
      retail: stocked.reduce((s, p) => s + retailValue(p), 0),
      noCost: stocked.filter((p) => !p.cost && p.stock > 0).length,
      low: stocked.filter(isLow).length,
      sleeping: stocked.filter((p) => p.stock > 0 && !((sold.get(p.id) ?? 0) > 0) && p.createdAt < today - SALES_WINDOW_DAYS * DAY).sort((a, b) => costValue(b) - costValue(a)),
      losses: OUT_REASONS.map((reason) => ({ reason, value: out.filter((m) => m.reason === reason).reduce((s, m) => s + Math.round(-m.qty * (m.unitCost ?? 0)), 0) })).filter((x) => x.value > 0),
    }
  }, [today, settings.coverDays])

  const order = async (supplierId: string, rows: NonNullable<typeof data>['reorder']) => {
    const id = await createPurchase(data?.suppliers.get(supplierId), rows.map((r) => purchaseItem(r.product, r.suggest)))
    navigate(`/inventory/orders/${id}`)
  }

  return (
    <Page title={t('nav.inventory')} wide nav>
      {data && (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Stat label={t('stock.valueCost')} value={peso(data.cost)} detail={data.noCost ? t('stock.noCost', { count: data.noCost }) : undefined} />
            <Stat label={t('stock.valueRetail')} value={peso(data.retail)} />
            <Stat label={t('stock.products')} value={fmtQty(data.stocked.length)} />
            <Stat label={t('stock.lowNow')} value={fmtQty(data.low)} />
          </div>
          <nav aria-label={t('nav.inventory')} className="mb-3 grid gap-2 sm:grid-cols-2 lg:mb-5 lg:grid-cols-4">
            <Go to="/inventory/count" icon={ClipboardList} label={t('count.title')} detail={data.counting ? t('count.open') : undefined} />
            <Go to="/inventory/orders" icon={Truck} label={t('purchase.title')} detail={data.waiting ? t('purchase.waiting', { count: data.waiting }) : undefined} />
            <Go to="/inventory/moves" icon={History} label={t('stock.history')} />
            <Go to="/inventory/suppliers" icon={Users} label={t('suppliers.title')} />
          </nav>

          <div className="grid gap-3 lg:grid-cols-3 lg:items-start lg:gap-5">
            <Card title={t('reorder.title')} className="lg:col-span-2">
              <p className="mb-3 text-muted">{t('reorder.hint', { days: settings.coverDays })}</p>
              {data.reorder.length === 0 && <Empty icon={CheckCheck}>{t('reorder.none')}</Empty>}
              {[...groupBy(data.reorder, (r) => (r.product.supplierId && data.suppliers.has(r.product.supplierId) ? r.product.supplierId : ''))].map(([supplierId, rows]) => (
                <section key={supplierId} className="mb-4 last:mb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                    <h3 className="text-lg font-bold">{data.suppliers.get(supplierId)?.name ?? t('products.noSupplier')}</h3>
                    <Button onClick={() => order(supplierId, rows)}><FileInput className="size-5" aria-hidden /> {t('reorder.make', { count: rows.length })}</Button>
                  </div>
                  <ul className="divide-y divide-line">
                    {rows.map((r) => <ReorderRow key={r.product.id} product={r.product} suggest={r.suggest} daysLeft={r.daysLeft} />)}
                  </ul>
                </section>
              ))}
            </Card>
            <div className="grid gap-3 lg:gap-5">
              <Card title={t('stock.losses')}><RankList empty={t('stock.noLosses')} rows={data.losses.map((x) => ({ name: t(`stock.reason.${x.reason}`), value: x.value }))} /></Card>
              <Card title={t('stock.sleeping')}>
                <p className="mb-3 text-muted">{t('stock.sleepingHint')}</p>
                <RankList empty={t('stock.noSleeping')} rows={data.sleeping.slice(0, 8).map((p) => ({ name: p.name, value: costValue(p), detail: fmtQty(p.stock) }))} />
              </Card>
            </div>
          </div>
        </>
      )}
    </Page>
  )
}

function ReorderRow({ product, suggest, daysLeft }: { product: Product; suggest: number; daysLeft?: number }) {
  const { t } = useTranslation()
  const item = purchaseItem(product, suggest)
  return (
    <li className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <Link to={`/products/${product.id}`} className="flex min-h-14 items-center break-words text-lg font-bold hover:underline">{product.name}</Link>
        <div className="flex flex-wrap items-center gap-2 text-muted">{stockLabel(product)}
          {product.stock <= 0 ? <Badge tone="bad">{t('sell.out')}</Badge> : daysLeft !== undefined && <Badge tone="warn">{t('reorder.daysLeft', { count: Math.floor(daysLeft) })}</Badge>}
        </div>
      </div>
      <div className="text-right"><div className="text-sm text-muted">{t('reorder.buy')}</div><b className="text-lg">{fmtQty(item.qty)} {item.unitName}</b></div>
    </li>
  )
}
