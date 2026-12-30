'use client'

import React, { createContext, use, useCallback, useEffect, useState } from 'react'
import { darkMediaQuery, themeLocalStorageKey } from './shared'
import type { Theme, ThemeContextType } from './types'
import { themeIsValid } from './types'

const ThemeContext = createContext<ThemeContextType>({ setTheme: () => null })

function readPreference(): Theme | null {
  try {
    const stored = window.localStorage.getItem(themeLocalStorageKey)
    return themeIsValid(stored) ? stored : null
  } catch {
    return null
  }
}

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  // Undefined until hydration, null for Auto. A blocked write must not
  // prevent a change of palette for the current document.
  const [preference, setPreference] = useState<Theme | null>()

  useEffect(() => {
    setPreference(readPreference())
  }, [])

  useEffect(() => {
    if (preference === undefined) return
    const media = window.matchMedia(darkMediaQuery)
    const apply = () => {
      document.documentElement.dataset.theme = preference ?? (media.matches ? 'dark' : 'light')
    }
    apply()
    if (preference !== null) return
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [preference])

  const setTheme = useCallback((next: Theme | null) => {
    setPreference(next)
    try {
      if (next === null) window.localStorage.removeItem(themeLocalStorageKey)
      else window.localStorage.setItem(themeLocalStorageKey, next)
    } catch {
      // Private browsing can deny access to localStorage.
    }
  }, [])

  return <ThemeContext value={{ preference, setTheme }}>{children}</ThemeContext>
}

export const useTheme = (): ThemeContextType => use(ThemeContext)
