import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Copy, Printer, Share2 } from 'lucide-react'
import { db, type Sale } from '../lib/db'
import { peso } from '../lib/money'
import { lineTotal } from '../lib/order'
import { fmtQty } from '../lib/qty'
import { onOpenReceipt, receiptNo, receiptText, receiptTotals } from '../lib/receipt'
import { useSettings } from '../lib/settings'
import { useToast } from '../lib/toast'
import { Button, Modal } from './ui'

/** The paper itself: always black on white, on screen and printed. */
function ReceiptPaper({ sale }: { sale: Sale }) {
  const { t } = useTranslation()
  const { settings } = useSettings()
  return (
    <div className="bg-white text-sm leading-snug text-black">
      <div className="mb-2 text-center">
        <div className="text-lg font-bold">{settings.storeName}</div>
        {settings.address && <div className="whitespace-pre-line">{settings.address}</div>}
        {settings.phone && <div>{settings.phone}</div>}
      </div>
      <div className="flex justify-between gap-2"><span>{receiptNo(sale.no)}</span><span>{new Date(sale.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span></div>
      {sale.staffName && <div>{t('receipt.cashier', { name: sale.staffName })}</div>}
      {sale.voided && <div className="font-bold">{t('receipt.cancelled')}</div>}
      <ul className="my-2 border-y border-dashed border-black py-1">
        {sale.items.map((i, n) => (
          <li key={n} className="py-0.5">
            <div>{i.name}</div>
            <div className="flex justify-between gap-2 tabular-nums"><span>{fmtQty(i.qty)} {i.unitName !== '-' && i.unitName} × {peso(i.price)}</span><span>{peso(lineTotal(i))}</span></div>
          </li>
        ))}
      </ul>
      {receiptTotals(sale, t).map((r) => (
        <div key={r.label} className={`flex justify-between gap-2 tabular-nums ${r.strong ? 'text-lg font-bold' : ''}`}><span>{r.label}</span><span>{r.amount}</span></div>
      ))}
      <div className="mt-2 border-t border-dashed border-black pt-2 text-center">
        {settings.receiptNote && <div className="whitespace-pre-line">{settings.receiptNote}</div>}
        <div className="text-xs">{t('receipt.notOfficial')}</div>
      </div>
    </div>
  )
}

/** A sale's receipt: see it, print it (any printer the device knows, on 58 or 80 mm paper), or send it. */
export function ReceiptModal({ saleId, onClose }: { saleId: string; onClose: () => void }) {
  const { t } = useTranslation()
  const { settings } = useSettings()
  const toast = useToast()
  const [printing, setPrinting] = useState(false)
  const sale = useLiveQuery(() => db.sales.get(saleId), [saleId])

  const print = () => {
    setPrinting(true)
    // Wait for the printed copy to be on the page, then open the print window.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.body.classList.add('printing')
      // Some phones go on running while the print window is open, so clean up only once it closes.
      window.addEventListener('afterprint', () => { document.body.classList.remove('printing'); setPrinting(false) }, { once: true })
      window.print()
    }))
  }
  const send = async () => {
    const text = receiptText(sale!, settings, t)
    if ('share' in navigator) return navigator.share({ text }).catch(() => {})
    await (navigator as Navigator).clipboard.writeText(text)
    toast(t('receipt.copied'))
  }

  return (
    <Modal open onClose={onClose} title={t('receipt.title')}>
      {sale && (
        <>
          <div className="mx-auto mb-4 w-full max-w-xs rounded-md border border-line bg-white p-4"><ReceiptPaper sale={sale} /></div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={send}>
              {'share' in navigator ? <><Share2 className="size-5" aria-hidden /> {t('receipt.send')}</> : <><Copy className="size-5" aria-hidden /> {t('receipt.copy')}</>}
            </Button>
            <Button onClick={print}><Printer className="size-5" aria-hidden /> {t('receipt.print')}</Button>
          </div>
          {printing && createPortal(<div className="print-only" style={{ width: `${settings.paper - 6}mm`, fontSize: '16px' }}><ReceiptPaper sale={sale} /></div>, document.body)}
        </>
      )}
    </Modal>
  )
}

/** Opens the receipt asked for by openReceipt(), on any page. */
export function ReceiptHost() {
  const [saleId, setSaleId] = useState('')
  useEffect(() => onOpenReceipt(setSaleId), [])
  return saleId ? <ReceiptModal saleId={saleId} onClose={() => setSaleId('')} /> : null
}
