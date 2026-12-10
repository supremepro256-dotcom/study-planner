import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { translations } from '../lib/i18n'
import type { Language, ThemeMode } from '../types'
import {
  PreferencesContext,
  type PreferencesContextValue,
} from './preferencesStore'

const THEME_STORAGE_KEY = 'study_planner_theme_v1'
const LANG_STORAGE_KEY = 'study_planner_lang_v1'

function getInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // ignore storage access issues
  }
  return 'light'
}

function getInitialLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY)
    if (saved === 'en' || saved === 'th') return saved
  } catch {
    // ignore storage access issues
  }
  return 'th'
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(getInitialTheme)
  const [lang, setLangState] = useState<Language>(getInitialLanguage)

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // ignore storage errors
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]')
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#171b1a' : '#2e483b')
    }
  }, [theme])

  useEffect(() => {
    document.documentElement.lang = lang
    document.title = translations[lang].pageTitle
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang)
    } catch {
      // ignore storage errors
    }
  }, [lang])

  const setTheme = useCallback((next: ThemeMode) => setThemeState(next), [])
  const toggleTheme = useCallback(
    () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark')),
    [],
  )

  const setLang = useCallback((next: Language) => setLangState(next), [])
  const toggleLang = useCallback(
    () => setLangState((prev) => (prev === 'th' ? 'en' : 'th')),
    [],
  )

  const value = useMemo<PreferencesContextValue>(
    () => ({
      theme,
      isDark: theme === 'dark',
      toggleTheme,
      setTheme,
      lang,
      toggleLang,
      setLang,
      t: translations[lang],
    }),
    [theme, lang, toggleTheme, setTheme, toggleLang, setLang],
  )

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  )
}
