import 'i18next'
import type { Strings } from './en'

// t('…') only accepts keys that exist in en.ts, so a typo or a missing text fails the build.
declare module 'i18next' {
  interface CustomTypeOptions { defaultNS: 'translation'; resources: { translation: Strings } }
}
