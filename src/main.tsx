import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/hanken-grotesk/index.css'
import './index.css'
import './i18n'
import App from './App'
import { applyTextSize, applyTheme, loadSettings, watchTheme } from './lib/settings'

// Set the chosen screen size and colors before the first paint, so nothing jumps.
applyTextSize(loadSettings().textSize)
applyTheme(loadSettings().theme)
watchTheme()

// Ask the browser not to clear our data when storage is low.
navigator.storage?.persist?.()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
