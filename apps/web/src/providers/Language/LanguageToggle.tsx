'use client'

import { Languages } from 'lucide-react'
import { setLanguage, useLanguage } from '.'

/** Names the other language in that language, so its speakers recognise it. */
export function LanguageToggle() {
  const { language } = useLanguage()
  const other = language === 'fil' ? 'en' : 'fil'
  return (
    <button
      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-input bg-card px-3 font-bold transition-colors hover:border-primary hover:text-primary"
      data-requires-js=""
      onClick={() => setLanguage(other)}
      type="button"
    >
      <Languages aria-hidden="true" className="size-5 text-primary" />
      <span data-l="en" lang="fil">
        Filipino
      </span>
      <span data-l="fil" lang="en">
        English
      </span>
    </button>
  )
}
