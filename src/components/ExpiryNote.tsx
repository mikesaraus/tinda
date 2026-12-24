import { useTranslation } from 'react-i18next'
import { CalendarClock } from 'lucide-react'
import type { Product } from '../lib/db'
import { daysUntil, expiresSoon, formatDate } from '../lib/expiry'

/** "Expires in 3 days" / "Expired Dec 1, 2026", shown only when the product is within the warning window. */
export function ExpiryNote({ product }: { product: Product }) {
  const { t } = useTranslation()
  if (!product.expiry || !expiresSoon(product)) return null
  const days = daysUntil(product.expiry)
  const text = days < 0 ? t('products.expired', { date: formatDate(product.expiry) }) : days === 0 ? t('products.expiresToday') : t('products.expiresIn', { count: days })
  return <div className={`flex items-center gap-1 font-bold ${days <= 0 ? 'text-danger-ink' : 'text-accent-ink'}`}><CalendarClock className="size-4 shrink-0" aria-hidden /> {text}</div>
}
