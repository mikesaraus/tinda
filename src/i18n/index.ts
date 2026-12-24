import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './en'
import fil from './fil'
import { loadSettings } from '../lib/settings'

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, fil: { translation: fil } },
  lng: loadSettings().lang,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})

// Screen readers and hyphenation follow the chosen language.
const setLang = (lang: string) => { document.documentElement.lang = lang }
setLang(i18n.language)
i18n.on('languageChanged', setLang)

export default i18n
