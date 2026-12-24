import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { peso } from '../lib/money'

export interface Bar { label: string; long: string; value: number }

/** A round number at or above the biggest value, so the axis reads 0 / 500 / 1,000 and not 0 / 437 / 874. */
function niceMax(v: number) {
  const pow = 10 ** Math.floor(Math.log10(v))
  return ([1, 2, 4, 5, 10].find((m) => m * pow >= v) ?? 10) * pow
}
const compact = new Intl.NumberFormat('en-PH', { notation: 'compact', maximumFractionDigits: 1 })
const tick = (pesos: number) => `₱${pesos >= 10_000 ? compact.format(pesos) : pesos.toLocaleString('en-PH')}`

/** Peso amounts over time, one series. Values are in centavos. Point at, tap or tab to a bar to read it; a table has every number. */
export function BarChart({ bars, title }: { bars: Bar[]; title: string }) {
  const { t } = useTranslation()
  const [at, setAt] = useState<number | null>(null)
  const top = niceMax(Math.max(100, ...bars.map((b) => b.value / 100)))
  const every = Math.ceil(bars.length / 7) // about 7 labels fit under a phone-sized chart
  const active = at === null ? undefined : bars[at]
  return (
    <figure aria-label={title}>
      <div className="relative ml-14 h-48" onPointerLeave={() => setAt(null)}>
        {[1, 0.5, 0].map((f) => (
          <div key={f} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${f * 100}%` }}>
            <span className="absolute -left-14 w-12 -translate-y-1/2 text-right text-sm tabular-nums text-muted">{tick(top * f)}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {bars.map((b, i) => (
            <button key={b.long} type="button" aria-label={`${b.long}: ${peso(b.value)}`} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => setAt(i)}
              className="flex h-full min-w-0 flex-1 items-end justify-center px-px">
              <span className={`block w-full max-w-6 rounded-t bg-chart transition-opacity ${at !== null && at !== i ? 'opacity-45' : ''}`} style={{ height: `${Math.max(b.value > 0 ? 1 : 0, (b.value / 100 / top) * 100)}%` }} />
            </button>
          ))}
        </div>
        {active && (
          <div className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#14231c] px-3 py-1.5 text-center text-white shadow-lg ring-1 ring-white/15" style={{ left: `clamp(3.5rem, ${((at! + 0.5) / bars.length) * 100}%, calc(100% - 3.5rem))` }}>
            <div className="font-bold">{peso(active.value)}</div>
            <div className="text-sm opacity-80">{active.long}</div>
          </div>
        )}
      </div>
      <div className="ml-14 mt-1 flex text-sm text-muted" aria-hidden>
        {bars.map((b, i) => <span key={b.long} className="relative h-5 min-w-0 flex-1"><span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{i % every === 0 ? b.label : ''}</span></span>)}
      </div>
      <details className="mt-3">
        <summary className="inline-flex min-h-14 items-center font-bold text-brand-ink">{t('report.asTable')}</summary>
        <table className="w-full">
          <tbody>{bars.map((b) => <tr key={b.long} className="border-t border-line"><th scope="row" className="py-1 text-left font-normal">{b.long}</th><td className="text-right tabular-nums">{peso(b.value)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  )
}

/** Names with a bar showing each one's share of the biggest, e.g. best sellers. */
export function RankList({ rows, empty }: { rows: { name: string; value: number; detail?: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  if (!rows.length) return <p className="py-2 text-muted">{empty}</p>
  return (
    <ul className="grid gap-3">
      {rows.map((r) => (
        <li key={r.name}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 break-words">{r.detail && <b className="tabular-nums">{r.detail} </b>}{r.name}</span>
            <b className="tabular-nums">{peso(r.value)}</b>
          </div>
          <div className="mt-1 h-2 rounded-r bg-sunken"><div className="h-full rounded-r bg-chart" style={{ width: `${Math.max(1, (r.value / max) * 100)}%` }} /></div>
        </li>
      ))}
    </ul>
  )
}
