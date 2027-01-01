'use client'

import type { Bilingual } from '@lunas/care-guides'
import { Check, Share2 } from 'lucide-react'
import { useState } from 'react'
import { T } from '@/components/T'
import { useLanguage } from '@/providers/Language'
import { cn } from '@/utilities/ui'

/** Sends the page to a relative, through whatever app the phone offers. */
export function ShareButton({ title, className }: { title: Bilingual; className?: string }) {
  const { language, t } = useLanguage()
  const [copied, setCopied] = useState(false)

  const share = async () => {
    const url = new URL(window.location.href)
    // The relative opens it in the language it was sent in.
    url.search = language === 'fil' ? '?lang=fil' : ''
    url.hash = ''
    try {
      if ('share' in navigator) {
        await navigator.share({ title: t(title), url: url.href })
      } else {
        await window.navigator.clipboard.writeText(url.href)
        setCopied(true)
        setTimeout(() => setCopied(false), 4000)
      }
    } catch {
      // Closing the share sheet is not an error.
    }
  }
  return (
    <button
      className={cn(
        'inline-flex min-h-13 items-center justify-center gap-2 rounded-xl border-2 border-primary bg-card px-4 text-lg font-bold text-primary hover:bg-accent',
        className,
      )}
      data-no-print=""
      data-requires-js=""
      onClick={() => void share()}
      type="button"
    >
      {copied ? (
        <Check aria-hidden="true" className="size-6" />
      ) : (
        <Share2 aria-hidden="true" className="size-6" />
      )}
      <span aria-live="polite">
        {copied ? (
          <T en="Link copied" fil="Nakopya ang link" />
        ) : (
          <T en="Send to family" fil="Ipadala sa pamilya" />
        )}
      </span>
    </button>
  )
}
