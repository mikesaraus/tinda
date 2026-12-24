import { createContext, useContext } from 'react'

export interface Settings {
  storeName: string
  mode: 'simple' | 'advanced' | 'expert' // expert = advanced + several open orders at once
  pin: string // empty = no PIN. Protects editing, settings and reports.
  gcashQr: string // data URL of the owner's GCash/Maya QR code
  gcashName: string
  textSize: TextSize
  theme: Theme
  lang: Lang
  address: string // printed on receipts
  phone: string
  receiptNote: string // e.g. "Thank you, come again!"
  paper: 58 | 80 // receipt paper width in mm
  taxRate: number // percent of VAT included in prices, 0 = off
  costing: 'latest' | 'average' // how Add stock updates a product's cost
  coverDays: number // reorder enough stock to last this many days
}

export type Theme = 'light' | 'dark' | 'auto'
export type Lang = 'en' | 'fil'

/** How big text and buttons are. Everything is sized in rem, so this sets the base (root) font size. */
export type TextSize = 'small' | 'medium' | 'large'
export const TEXT_SIZES: TextSize[] = ['small', 'medium', 'large']
/** Base size in px. Small stays at 16px so a min-h-14 button is still 56px tall. */
export const TEXT_SIZE_PX: Record<TextSize, number> = { small: 16, medium: 18, large: 20 }

export function applyTextSize(size: TextSize) {
  document.documentElement.style.fontSize = `${TEXT_SIZE_PX[size] ?? TEXT_SIZE_PX.large}px`
}

const darkQuery = '(prefers-color-scheme: dark)'

/** Light, dark, or whatever the device uses. The colors themselves are in index.css. */
export function applyTheme(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'auto' && window.matchMedia(darkQuery).matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1512' : '#0b3b28')
}

/** Follow the device when it switches between light and dark. */
export const watchTheme = () => window.matchMedia(darkQuery).addEventListener('change', () => applyTheme(loadSettings().theme))

export const DEFAULTS: Settings = {
  storeName: 'My Store', mode: 'simple', pin: '', gcashQr: '', gcashName: '', textSize: 'small', theme: 'light', lang: 'en',
  address: '', phone: '', receiptNote: '', paper: 58, taxRate: 0, costing: 'latest', coverDays: 14,
}
export const SETTINGS_KEY = 'settings'

export function loadSettings(): Settings {
  try {
    const saved = localStorage.getItem(SETTINGS_KEY)
    // New installs start at Smaller. Phones that already used the app before Screen size existed keep the big size they know.
    const legacy = saved ? { textSize: 'large' as const } : {}
    return { ...DEFAULTS, ...legacy, ...JSON.parse(saved || '{}') }
  } catch {
    return DEFAULTS
  }
}

export interface SettingsCtx {
  settings: Settings
  update: (patch: Partial<Settings>) => void
  /** Advanced features are on (Advanced or Expert mode). */
  advanced: boolean
  /** Expert mode: several open orders at once (eateries, dine-in). */
  expert: boolean
  /** True when no PIN is set, or the owner entered it this session. */
  unlocked: boolean
  unlock: (pin: string) => boolean
  lock: () => void
  /** Who is selling now (undefined = the owner, or a store without staff). Saved on each sale. */
  cashier?: Cashier
  setCashier: (c: Cashier | undefined) => void
}

export interface Cashier { id: string; name: string }

export const SettingsContext = createContext<SettingsCtx | null>(null)

export function useSettings() {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be inside SettingsProvider')
  return ctx
}
