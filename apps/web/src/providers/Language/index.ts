'use client'

import type { Bilingual, Language } from '@lunas/care-guides'
import { useSyncExternalStore } from 'react'
import { LANGUAGE_KEY } from './InitLanguage'

const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const current = (): Language => (document.documentElement.dataset.lang === 'fil' ? 'fil' : 'en')

export function setLanguage(language: Language): void {
  document.documentElement.dataset.lang = language
  document.documentElement.lang = language
  try {
    window.localStorage.setItem(LANGUAGE_KEY, language)
  } catch {
    // The choice still holds for this page.
  }
  // A ?lang= link must not undo the choice when the page is opened again.
  const url = new URL(window.location.href)
  if (url.searchParams.has('lang')) {
    url.searchParams.delete('lang')
    window.history.replaceState(window.history.state, '', url)
  }
  for (const listener of listeners) listener()
}

/**
 * The language on screen, for attributes and spoken text. Visible words use
 * <T> instead: it is right before scripts run and in the static HTML.
 */
export function useLanguage(): { language: Language; t: (text: Bilingual) => string } {
  const language = useSyncExternalStore(subscribe, current, () => 'en' as const)
  return { language, t: (text) => text[language] }
}
