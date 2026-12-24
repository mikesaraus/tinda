import { useState, type ReactNode } from 'react'
import i18n from '../i18n'
import { SETTINGS_KEY, SettingsContext, applyTextSize, applyTheme, loadSettings, type Cashier, type Settings, type SettingsCtx } from '../lib/settings'

const CASHIER_KEY = 'cashier'
const loadCashier = (): Cashier | undefined => {
  try { return JSON.parse(localStorage.getItem(CASHIER_KEY) || 'null') ?? undefined } catch { return undefined }
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(loadSettings)
  const [ownerSession, setOwnerSession] = useState(false)
  const [cashier, setCashierState] = useState(loadCashier)

  const update = (patch: Partial<Settings>) => {
    if (patch.pin) setOwnerSession(true) // whoever just set the PIN stays unlocked
    if (patch.textSize) applyTextSize(patch.textSize)
    if (patch.theme) applyTheme(patch.theme)
    if (patch.lang) void i18n.changeLanguage(patch.lang)
    setSettings((s) => {
      const next = { ...s, ...patch }
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next))
      return next
    })
  }

  const value: SettingsCtx = {
    settings,
    update,
    advanced: settings.mode !== 'simple',
    expert: settings.mode === 'expert',
    unlocked: !settings.pin || ownerSession,
    unlock: (pin) => {
      const ok = pin === settings.pin
      if (ok) setOwnerSession(true)
      return ok
    },
    lock: () => setOwnerSession(false),
    cashier,
    setCashier: (c) => {
      if (c) localStorage.setItem(CASHIER_KEY, JSON.stringify(c))
      else localStorage.removeItem(CASHIER_KEY)
      setCashierState(c)
      if (c) setOwnerSession(false) // handing the phone to a helper locks the owner's screens
    },
  }
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}
