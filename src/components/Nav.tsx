import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BarChart3, BookUser, Boxes, House, Package, ReceiptText, Settings, ShoppingCart, type LucideIcon } from 'lucide-react'
import { useSettings } from '../lib/settings'

type Item = [to: string, icon: LucideIcon, label: string]

/** Wide screens: every section, always in view at the left. Icon with its name under it. */
export function Rail() {
  const { t } = useTranslation()
  const { advanced } = useSettings()
  const items: Item[] = [
    ['/', House, t('nav.home')],
    ['/sell', ShoppingCart, t('nav.sellShort')],
    ['/products', Package, t('nav.products')],
    ...(advanced ? [['/inventory', Boxes, t('nav.inventory')], ['/sales', ReceiptText, t('nav.sales')]] as Item[] : []),
    ['/utang', BookUser, t('nav.utangShort')],
    ['/report', BarChart3, t('nav.reportShort')],
    ['/settings', Settings, t('nav.settings')],
  ]
  return (
    <nav aria-label={t('nav.main')} className="sticky top-0 z-30 hidden h-screen supports-[height:1dvh]:h-dvh w-28 shrink-0 flex-col gap-1 overflow-y-auto bg-rail p-2 lg:flex">
      {items.map(([to, Icon, label]) => (
        <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) =>
          `flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl px-1 text-center text-sm font-bold leading-tight transition-colors ${isActive ? 'bg-accent text-[#14231c]' : 'text-rail-ink hover:bg-white/10 active:bg-white/15'}`}>
          <Icon className="size-6" aria-hidden />{label}
        </NavLink>
      ))}
    </nav>
  )
}

/** Phones and upright tablets: the five main pages. Everything else has its own button on Home. */
export function BottomNav() {
  const { t } = useTranslation()
  const items: Item[] = [
    ['/', House, t('nav.home')],
    ['/sell', ShoppingCart, t('nav.sellShort')],
    ['/products', Package, t('nav.products')],
    ['/utang', BookUser, t('nav.utangShort')],
    ['/report', BarChart3, t('nav.reportShort')],
  ]
  return (
    <nav aria-label={t('nav.main')} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface px-1 pb-[env(safe-area-inset-bottom)] lg:hidden">
      {items.map(([to, Icon, label]) => (
        <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex min-h-16 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg text-sm font-bold ${isActive ? 'text-brand-ink' : 'text-muted'}`}>
          {({ isActive }) => (
            <>
              <span className={`rounded-full px-4 py-0.5 ${isActive ? 'bg-brand-soft' : ''}`}><Icon className="size-6" aria-hidden /></span>
              <span className="max-w-full truncate px-0.5">{label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
