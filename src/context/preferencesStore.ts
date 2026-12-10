import { createContext, useContext } from 'react'
import type { TranslationDict } from '../lib/i18n'
import type { Language, ThemeMode } from '../types'

export interface PreferencesContextValue {
  theme: ThemeMode
  isDark: boolean
  toggleTheme: () => void
  setTheme: (next: ThemeMode) => void
  lang: Language
  toggleLang: () => void
  setLang: (next: Language) => void
  t: TranslationDict
}

export const PreferencesContext =
  createContext<PreferencesContextValue | null>(null)

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext)
  if (!ctx) {
    throw new Error('usePreferences must be used within PreferencesProvider')
  }
  return ctx
}
