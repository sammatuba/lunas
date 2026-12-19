'use client'

import { usePathname } from 'next/navigation'
import React, { useEffect, useState } from 'react'
import { Logo } from '@/components/Logo/Logo'

import { useHeaderTheme } from '@/providers/HeaderTheme'

interface HeaderClientProps {
  navItems: ReadonlyArray<{ href: string; label: string }>
}

export const HeaderClient: React.FC<HeaderClientProps> = ({ navItems }) => {
  /* Storing the value in a useState to avoid hydration errors */
  const [theme, setTheme] = useState<string | null>(null)
  const { headerTheme, setHeaderTheme } = useHeaderTheme()
  const pathname = usePathname()

  useEffect(() => {
    setHeaderTheme(null)
  }, [pathname, setHeaderTheme])

  useEffect(() => {
    if (headerTheme && headerTheme !== theme) setTheme(headerTheme)
  }, [headerTheme, theme])

  return (
    <header
      className="sticky top-0 z-40 border-b border-border/60 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/90"
      {...(theme ? { 'data-theme': theme } : {})}
    >
      <div className="container flex items-center justify-between py-3.5">
        {/* Internal navigation is plain anchors: the site is a prerendered
            multi-page document set (Amendment 4). The app-router client
            runtime stays mounted for the active-path highlight, but with no
            Links mounted it never fetches RSC payloads or route trees. */}
        <a href="/" className="rounded-md focus-visible:outline-offset-4" aria-label="Lunas — home">
          {/* No invert filter: the Logo is a token-colored wordmark, not an
              image that needs inverting on dark header themes. */}
          <Logo textClassName="hidden sm:inline" />
        </a>
        <nav aria-label="Primary" className="flex items-center gap-1">
          {navItems.map((item) => {
            const active = pathname === item.href
            return (
              <a
                aria-current={active ? 'page' : undefined}
                className={`rounded-md px-2 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:px-3 ${
                  active ? 'text-foreground' : 'text-muted-foreground'
                }`}
                href={item.href}
                key={item.href}
              >
                {item.label}
              </a>
            )
          })}
        </nav>
      </div>
    </header>
  )
}
