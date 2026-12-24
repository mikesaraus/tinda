import { useTranslation } from 'react-i18next'
import { addStarterProducts, removeStarterProducts } from '../lib/actions'
import { useToast } from '../lib/toast'
import { PackagePlus } from 'lucide-react'
import { Button } from './ui'

/** One tap adds the common-products starter list (stock 0), with Undo. */
export function StarterProducts() {
  const { t } = useTranslation()
  const toast = useToast()
  const add = async () => {
    const { added, barcoded } = await addStarterProducts()
    if (added.length) return toast(t('products.starterAdded', { count: added.length }), () => removeStarterProducts(added))
    toast(barcoded ? t('products.starterBarcoded', { count: barcoded }) : t('products.starterNone'))
  }
  return (
    <div>
      <p className="mb-3 text-muted">{t('products.starterHint')}</p>
      <Button className="w-full" onClick={add}><PackagePlus className="size-5" aria-hidden /> {t('products.starterAdd')}</Button>
      <p className="mt-2 text-sm text-muted">{t('products.starterCredit')}</p>
    </div>
  )
}
