import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { getLocale, translate, type AppLanguage, type LocaleDictionary } from '@shared/i18n'

interface I18nContextValue {
  language: AppLanguage
  locale: LocaleDictionary
  t: (key: string, params?: Record<string, string | number>) => string
}

const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  locale: getLocale('en'),
  t: (key, params) => translate('en', key, params)
})

export function I18nProvider({
  language,
  children
}: {
  language: AppLanguage
  children: ReactNode
}): React.JSX.Element {
  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      locale: getLocale(language),
      t: (key, params) => translate(language, key, params)
    }),
    [language]
  )
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext)
}
