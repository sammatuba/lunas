'use client'

import { useEffect } from 'react'

/**
 * Registers /sw.js after hydration. Registration is skipped in development
 * (`next dev`) so the SW cache never shadows live source edits; the static
 * build and the deployed site both run with NODE_ENV=production.
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      return
    }
    if (!('serviceWorker' in navigator)) {
      return
    }
    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* a failed registration only means no offline support */
      })
    }
    if (document.readyState === 'complete') {
      register()
    } else {
      window.addEventListener('load', register, { once: true })
      return () => {
        window.removeEventListener('load', register)
      }
    }
  }, [])

  return null
}
