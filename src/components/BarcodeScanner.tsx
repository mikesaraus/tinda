import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { looksLikeBarcode, normalizeBarcode } from '../lib/barcode'
import { getDetector } from '../lib/scanner'
import { Check, TriangleAlert } from 'lucide-react'
import { Button, Modal, Notice, inputClass } from './ui'

/** Camera barcode scanner, with a box to type the number when the camera can't read it. Mount it only while open. */
export function BarcodeScanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const video = useRef<HTMLVideoElement>(null)
  const report = useRef(onCode)
  const [status, setStatus] = useState<'starting' | 'scanning' | 'failed'>('starting')
  const [typed, setTyped] = useState('')

  useEffect(() => { report.current = onCode })

  useEffect(() => {
    let stream: MediaStream | undefined
    let stopped = false
    let timer = 0
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('No camera')
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        if (stopped) return
        const v = video.current!
        v.srcObject = stream
        await v.play()
        const detector = await getDetector()
        if (stopped) return
        setStatus('scanning')
        const tick = async () => {
          if (stopped) return
          if (v.readyState >= 2) {
            const found = await detector.detect(v).catch(() => [])
            const code = found.map((f) => f.rawValue).find(looksLikeBarcode)
            if (code && !stopped) {
              stopped = true
              navigator.vibrate?.(80)
              report.current(normalizeBarcode(code))
              return
            }
          }
          timer = window.setTimeout(tick, 200)
        }
        void tick()
      } catch {
        if (!stopped) setStatus('failed')
      }
    }
    void start()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((tr) => tr.stop())
    }
  }, [])

  return (
    <Modal open onClose={onClose} title={t('scan.title')}>
      {status === 'failed' ? (
        <Notice tone="warn" icon={TriangleAlert} className="mb-3">{t('scan.noCamera')}</Notice>
      ) : (
        <>
          <div className="relative mb-2 overflow-hidden rounded-2xl bg-black">
            <video ref={video} className="aspect-[4/3] w-full object-cover" playsInline muted />
            <div className="pointer-events-none absolute inset-x-6 top-1/2 h-0.5 bg-red-500 shadow-[0_0_8px_red]" />
          </div>
          <p className="mb-3 text-center text-lg">{status === 'starting' ? t('scan.starting') : t('scan.hint')}</p>
        </>
      )}
      <label className="block">
        <span className="mb-1 block font-bold">{t('scan.typeLabel')}</span>
        <input className={`${inputClass} mb-2`} inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, '').slice(0, 14))}
          onKeyDown={(e) => { if (e.key === 'Enter' && looksLikeBarcode(typed)) onCode(normalizeBarcode(typed)) }} />
      </label>
      <Button className="w-full" disabled={!looksLikeBarcode(typed)} onClick={() => onCode(normalizeBarcode(typed))}><Check className="size-5" aria-hidden /> {t('scan.add')}</Button>
    </Modal>
  )
}
