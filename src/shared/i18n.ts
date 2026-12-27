import en from './locales/en.json'
import pl from './locales/pl.json'

export type AppLanguage = 'en' | 'pl'

export type LocaleDictionary = typeof en

const LOCALES: Record<AppLanguage, LocaleDictionary> = {
  en,
  pl
}

export function normalizeLanguage(value?: unknown): AppLanguage {
  return value === 'pl' ? 'pl' : 'en'
}

export function getLocale(lang: AppLanguage): LocaleDictionary {
  return LOCALES[lang] || en
}

export function translate(
  lang: AppLanguage,
  key: string,
  params?: Record<string, string | number>
): string {
  const parts = key.split('.')
  let cur: unknown = LOCALES[lang] || en
  for (const p of parts) {
    if (cur && typeof cur === 'object' && p in cur) {
      cur = (cur as Record<string, unknown>)[p]
    } else {
      cur = undefined
      break
    }
  }
  if (typeof cur !== 'string') {
    let fallback: unknown = en
    for (const p of parts) {
      if (fallback && typeof fallback === 'object' && p in fallback) {
        fallback = (fallback as Record<string, unknown>)[p]
      } else {
        fallback = undefined
        break
      }
    }
    cur = typeof fallback === 'string' ? fallback : key
  }
  let text = cur as string
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v))
    }
  }
  return text
}
