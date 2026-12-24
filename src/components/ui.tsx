import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Archive, ArrowLeft, Check, ChevronDown, ChevronUp, Delete, RotateCcw, Undo2, X, type LucideIcon } from 'lucide-react'
import { looksLikeBarcode } from '../lib/barcode'
import { peso } from '../lib/money'
import { buttonClass, type Variant } from '../lib/buttonClass'
import { ToastContext, type ToastAction, type ToastUndo } from '../lib/toast'
import { BottomNav, Rail } from './Nav'

/* Design rules: big targets (≥56px), icon + text label, high contrast, no hidden menus. Colors are the tokens in index.css. */

/** While an async `onClick` is still saving (and just after), more taps are ignored, so a double tap can't save twice. */
export function Button({ variant = 'primary', className = '', type = 'button', onClick, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const saving = useRef(false)
  const click = async (e: MouseEvent<HTMLButtonElement>) => {
    if (saving.current) return
    const result = onClick?.(e) as unknown
    if (typeof (result as Promise<unknown> | undefined)?.then !== 'function') return
    saving.current = true
    try { await result } finally { window.setTimeout(() => { saving.current = false }, 400) }
  }
  return <button type={type} {...props} onClick={onClick && click} className={buttonClass(variant, className)} />
}

/** One of several choices, shown pressed when chosen. */
export function Choice({ on, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean }) {
  return (
    <button type="button" aria-pressed={on} {...props}
      className={`flex min-h-14 items-center justify-center gap-2 rounded-xl border px-3 font-bold leading-tight transition-colors ${on ? 'border-brand bg-brand text-white' : 'border-line-strong bg-surface hover:bg-sunken'} ${className}`} />
  )
}

/** A group of content on the page. */
export function Card({ title, right, children, className = '' }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-surface p-4 ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex items-center gap-2">
          <h2 className="min-w-0 flex-1 text-xl font-bold">{title}</h2>
          {right}
        </div>
      )}
      {children}
    </section>
  )
}

type Tone = 'good' | 'warn' | 'bad' | 'info' | 'plain'
const tones: Record<Tone, string> = {
  good: 'bg-brand-soft text-brand-ink', warn: 'bg-accent-soft text-accent-ink', bad: 'bg-danger-soft text-danger-ink', info: 'bg-info-soft text-info-ink', plain: 'bg-sunken text-muted',
}
export function Badge({ tone = 'plain', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-sm font-bold ${tones[tone]}`}>{children}</span>
}

/** A message with an icon, in the color of how urgent it is. */
export function Notice({ tone = 'info', icon: Icon, children, className = '' }: { tone?: Tone; icon: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <div className={`flex items-center gap-3 rounded-xl p-3 font-bold ${tones[tone]} ${className}`}>
      <Icon className="size-6 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

/** A list with nothing in it: says what will be here and how to start. */
export function Empty({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center text-lg text-muted">
      <Icon className="size-10" strokeWidth={1.5} aria-hidden />
      <div className="max-w-md">{children}</div>
    </div>
  )
}

/**
 * `wide` lets a page use more of a tablet or desktop screen (1024px and up); `full` uses all of it. Phones look the same.
 * `nav` shows the bottom buttons on phones: for main pages, not for pages with their own bar at the bottom (Sell, forms).
 */
export function Page({ title, children, back = true, right, wide, nav = false }: { title: string; children: ReactNode; back?: boolean; right?: ReactNode; wide?: boolean | 'full'; nav?: boolean }) {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const width = `max-w-3xl ${wide === 'full' ? 'lg:max-w-none' : wide ? 'lg:max-w-7xl' : ''}`
  return (
    <div className="lg:flex">
      <Rail />
      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        {/* 4.5rem tall at every screen size: Sell pins its order row right under it. */}
        <header className="sticky top-0 z-20 h-[4.5rem] border-b border-line bg-surface">
          <div className={`mx-auto flex h-full items-center gap-2 px-3 lg:px-6 ${width}`}>
            {back && (
              // On wide screens the main pages are always in the rail, so they need no Back.
              <button onClick={() => navigate(-1)} className={`${nav || wide === 'full' ? 'lg:hidden' : ''} flex min-h-14 items-center gap-1 rounded-xl px-1 font-bold hover:bg-sunken sm:px-2 active:bg-sunken`} aria-label={t('common.back')}>
                <ArrowLeft className="size-6" aria-hidden /> <span className={nav ? 'max-sm:sr-only' : ''}>{t('common.back')}</span>
              </button>
            )}
            <h1 className={`min-w-0 flex-1 line-clamp-2 break-words px-1 font-bold leading-tight ${right ? 'text-xl sm:text-2xl' : 'text-2xl'}`}>{title}</h1>
            {right}
          </div>
        </header>
        <main className={`mx-auto w-full flex-1 p-3 pb-32 lg:px-6 lg:pt-5 ${width}`}>{children}</main>
      </div>
      {nav && <BottomNav />}
    </div>
  )
}

/** The bar with the main action at the bottom of a form. Lines up with the page, beside the rail on wide screens. */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:left-28">
      <div className="mx-auto flex max-w-3xl gap-2 lg:px-3">{children}</div>
    </div>
  )
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  if (!open) return null
  return <ModalBody onClose={onClose} title={title} wide={wide}>{children}</ModalBody>
}

function ModalBody({ onClose, title, children, wide }: { onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })

  // Keyboard: Escape closes the top popup, Tab stays inside it, and focus returns to where it was.
  useEffect(() => {
    const el = box.current!
    const before = document.activeElement as HTMLElement | null
    if (!el.contains(before)) el.focus({ preventScroll: true })
    const isTop = () => [...document.querySelectorAll('[role="dialog"]')].at(-1) === el
    const onKey = (e: KeyboardEvent) => {
      if (!isTop()) return
      if (e.key === 'Escape') { e.preventDefault(); return close.current() }
      if (e.key !== 'Tab') return
      const items = [...el.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select, textarea')].filter((x) => x.offsetParent)
      const first = items[0]
      const last = items.at(-1)
      const at = document.activeElement
      if (e.shiftKey && (at === first || at === el)) { e.preventDefault(); last?.focus() }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden' // the page behind doesn't scroll
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      if (before?.isConnected) before.focus({ preventScroll: true })
    }
  }, [])

  // On the body, so a popup opened from the page header isn't covered by the bars at the bottom.
  return createPortal(
    <div className="backdrop fixed inset-0 z-40 flex items-end justify-center bg-black/55 sm:items-center sm:p-4" onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={`sheet flex max-h-[95vh] supports-[height:1dvh]:max-h-[95dvh] w-full flex-col overflow-y-auto rounded-t-3xl bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] outline-none sm:rounded-3xl ${wide ? 'max-w-3xl' : 'max-w-lg'}`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center gap-2">
          <h2 className="min-w-0 flex-1 break-words text-2xl font-bold leading-tight">{title}</h2>
          <Button variant="secondary" className="!px-4" onClick={onClose}><X className="size-5" aria-hidden /> {t('common.close')}</Button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="mb-4 block">
      <span className="mb-1 block font-bold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
    </label>
  )
}

export const inputClass = 'w-full min-h-14 rounded-xl border border-line-strong bg-surface px-4 text-lg placeholder:text-muted focus:border-brand focus:outline-3 focus:-outline-offset-1 focus:outline-brand/30'

/** A text box with an icon inside, at the left. */
export function SearchInput({ icon: Icon, className = '', ...props }: React.InputHTMLAttributes<HTMLInputElement> & { icon: LucideIcon; ref?: React.Ref<HTMLInputElement> }) {
  return (
    <div className={`relative min-w-0 flex-1 ${className}`}>
      <Icon className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
      <input type="search" {...props} className={`${inputClass} pl-12`} />
    </div>
  )
}

export function CheckRow({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center gap-3 font-bold">
      <input type="checkbox" className="size-7 shrink-0" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  )
}

/* ---------- Number keypad: avoids the tiny phone keyboard ---------- */

/**
 * `code` keeps every digit as typed (PINs like 0123); otherwise a leading 0 is replaced, as for amounts.
 * `places` is how many decimals can be typed (2 for money, 3 for kilos).
 */
export function AmountPad({ value, onChange, allowDecimal = true, code = false, places = 2 }: { value: string; onChange: (v: string) => void; allowDecimal?: boolean; code?: boolean; places?: number }) {
  const { t } = useTranslation()
  const press = (k: string) => {
    if (k === '⌫') return onChange(value.slice(0, -1))
    if (k === 'C') return onChange('')
    if (k === '.' && (code || !allowDecimal || value.includes('.'))) return
    if (value.includes('.') && value.split('.')[1].length >= places) return
    if (value.length >= 9) return
    onChange(value === '0' && k !== '.' && !code ? k : value + k)
  }

  // On a computer the number keys work too, unless a text box has focus. Only for the popup in front.
  const pad = useRef<HTMLDivElement>(null)
  const latest = useRef({ press, value, onChange })
  useEffect(() => { latest.current = { press, value, onChange } })
  useEffect(() => {
    // A barcode scanned while the pad is open is not an amount: its digits come much faster than typing, then Enter.
    let burst = ''
    let before = ''
    let last = 0
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input, textarea, select')) return
      const top = [...document.querySelectorAll('[role="dialog"]')].at(-1)
      if (top && !top.contains(pad.current)) return
      const fast = e.timeStamp - last < 50
      last = e.timeStamp
      if (e.key === 'Enter') {
        if (fast && looksLikeBarcode(burst)) { e.preventDefault(); latest.current.onChange(before) }
        burst = ''
      } else if (/^[\d.]$/.test(e.key)) {
        if (!fast) { burst = ''; before = latest.current.value }
        burst += e.key
        latest.current.press(e.key)
      } else if (e.key === 'Backspace') latest.current.press('⌫')
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', allowDecimal && !code ? '.' : 'C', '0', '⌫']
  return (
    <div ref={pad} className="grid grid-cols-3 gap-2">
      {keys.map((k) => (
        <button key={k} type="button" onClick={() => press(k)} aria-label={k === '⌫' ? t('common.deleteDigit') : k === 'C' ? t('common.clearDigits') : undefined}
          className="flex min-h-14 items-center justify-center rounded-xl border border-line bg-canvas text-3xl font-semibold hover:bg-sunken active:bg-line">
          {k === '⌫' ? <Delete className="size-7" aria-hidden /> : k}
        </button>
      ))}
    </div>
  )
}

export function AmountDisplay({ value, label }: { value: string; label?: string }) {
  return (
    <div className="mb-3 rounded-xl bg-sunken p-3 text-right">
      {label && <div className="text-left text-sm font-bold text-muted">{label}</div>}
      <div className="text-5xl font-bold">{peso(Math.round(parseFloat(value || '0') * 100) || 0)}</div>
    </div>
  )
}

/* ---------- Toast with Undo (instead of scary "Are you sure?" dialogs) ---------- */

interface ToastState { id: number; message: string; undo?: ToastUndo; action?: ToastAction }

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [toast, setToast] = useState<ToastState | null>(null)
  const timer = useRef<number>(0)
  const show = useCallback((message: string, undo?: ToastUndo, action?: ToastAction) => {
    window.clearTimeout(timer.current)
    setToast({ id: Date.now(), message, undo, action })
    timer.current = window.setTimeout(() => setToast(null), undo || action ? 8000 : 3000)
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const Extra = toast?.action?.icon
  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        // Sits above the sticky Pay/Save bars, and taps pass through it (except its buttons) so it never blocks the next sale.
        // Layered below modals (z-40), so an open modal covers it and its keypad can't be mistaken for Undo.
        <div className="no-print pointer-events-none fixed inset-x-0 bottom-24 z-[35] flex justify-center px-3" role="status">
          <div key={toast.id} className="sheet flex w-full max-w-lg items-center gap-2 rounded-2xl bg-[#14231c] p-3 text-white shadow-xl ring-1 ring-white/15">
            <Check className="size-6 shrink-0 text-accent" aria-hidden />
            <span className="min-w-0 flex-1 text-lg font-bold leading-tight">{toast.message}</span>
            {toast.action && (
              <button type="button" className="pointer-events-auto flex min-h-14 items-center gap-2 rounded-xl border border-white/40 px-3 font-bold active:bg-white/10" onClick={() => { toast.action?.run(); setToast(null) }}>
                {Extra && <Extra className="size-5" aria-hidden />} {toast.action.label}
              </button>
            )}
            {toast.undo && (
              <Button variant="warning" className="pointer-events-auto !px-4" onClick={async () => { await toast.undo?.(); setToast(null) }}>
                <Undo2 className="size-5" aria-hidden /> {t('common.undo')}
              </Button>
            )}
          </div>
        </div>
      )}
    </ToastContext.Provider>
  )
}

/* ---------- PIN pad for owner-only screens ---------- */

export function PinGate({ children, unlocked, onUnlock }: { children: ReactNode; unlocked: boolean; onUnlock: (pin: string) => boolean }) {
  const { t } = useTranslation()
  if (unlocked) return <>{children}</>
  return <Page title={t('pin.title')} nav><PinPrompt onUnlock={onUnlock} /></Page>
}

/** The PIN pad on its own, for use inside a Modal. */
export function PinPrompt({ onUnlock, prompt }: { onUnlock: (pin: string) => boolean; prompt?: string }) {
  const { t } = useTranslation()
  const [pin, setPin] = useState('')
  const [error, setError] = useState(false)
  const submit = (p: string) => {
    if (!onUnlock(p)) { setError(true); setPin('') }
  }
  return (
    <div className="mx-auto w-full max-w-sm">
      <p className="mb-3 text-lg">{prompt ?? t('pin.prompt')}</p>
      {/* Fixed height so the pad doesn't jump when the first dot appears. */}
      <div className="mb-3 flex h-20 items-center justify-center rounded-xl bg-sunken text-5xl leading-none tracking-[0.5em]" aria-live="polite">{'•'.repeat(pin.length)}</div>
      {error && <p className="mb-3 text-lg font-bold text-danger-ink">{t('pin.wrong')}</p>}
      <AmountPad allowDecimal={false} code value={pin} onChange={(v) => { setError(false); setPin(v.slice(0, 6)) }} />
      <Button className="mt-3 w-full text-xl" disabled={pin.length < 4} onClick={() => submit(pin)}>{t('common.ok')}</Button>
    </div>
  )
}

/** "Removed (n)" at the bottom of a list: tap to show removed items, each with a big Restore button. Hidden when empty. */
export function RemovedSection({ items }: { items: { id: string; label: string; detail?: string; onRestore: () => void }[] }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  if (!items.length) return null
  const Chevron = open ? ChevronUp : ChevronDown
  return (
    <section className="mt-8">
      <Button variant="secondary" className="w-full border-dashed" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Archive className="size-5" aria-hidden /> {t('common.removedList', { count: items.length })} <Chevron className="size-5" aria-hidden />
      </Button>
      {open && (
        <ul className="mt-2 grid gap-2">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-2 rounded-xl bg-sunken p-2 pl-4">
              <div className="min-w-0 flex-1">
                <div className="truncate text-lg font-bold">{i.label}</div>
                {i.detail && <div className="text-muted">{i.detail}</div>}
              </div>
              <Button variant="secondary" onClick={i.onRestore}><RotateCcw className="size-5" aria-hidden /> {t('common.restore')}</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function ProductImage({ photo, name, className = '' }: { photo?: string; name: string; className?: string }) {
  if (photo) return <img src={photo} alt="" loading="lazy" decoding="async" className={`aspect-square w-full rounded-lg object-cover ${className}`} />
  // Colored initials so items are still easy to tell apart without a photo.
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?'
  return (
    <div className={`@container flex aspect-square w-full items-center justify-center rounded-lg font-bold ${className}`} style={{ background: `hsl(${hue} 45% 86%)`, color: `hsl(${hue} 60% 24%)` }}>
      <span className="text-[38cqw]">{initials}</span>
    </div>
  )
}

/** Loads more of a long list as you scroll to it (see useShowMore), with a button for keyboards. */
export function ShowMore({ more, left }: { more?: () => void; left: number }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!more || !ref.current) return
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) more() }, { rootMargin: '600px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [more])
  if (!more) return null
  return <button ref={ref} type="button" onClick={more} className={buttonClass('secondary', 'mt-3 w-full')}>{t('common.showMore', { count: left })}</button>
}
