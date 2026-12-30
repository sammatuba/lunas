'use client'

import { usePathname } from 'next/navigation'
import React from 'react'
import { Logo } from '@/components/Logo/Logo'

interface HeaderClientProps {
  navItems: ReadonlyArray<{ href: string; label: string; compactLabel?: string }>
}

export const HeaderClient: React.FC<HeaderClientProps> = ({ navItems }) => {
  const pathname = usePathname()

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background">
      <div className="container flex items-center justify-between gap-1 py-2.5">
        {/* Internal navigation is plain anchors: the site is a prerendered
            multi-page document set (Amendment 4). The app-router client
            runtime stays mounted for the active-path highlight, but with no
            Links mounted it never fetches RSC payloads or route trees. */}
        <a
          href="/"
          className="flex h-11 items-center rounded-md focus-visible:outline-offset-4"
          aria-label="Lunas — home"
        >
          {/* No invert filter: the Logo is a token-colored wordmark, not an
              image that needs inverting on dark header themes. */}
          <Logo textClassName="hidden sm:inline" />
        </a>
        <nav
          aria-label="Primary"
          className="flex flex-wrap items-center justify-end min-[23rem]:gap-1"
        >
          {navItems.map((item) => {
            const active = pathname === item.href
            return (
              <a
                aria-current={active ? 'page' : undefined}
                className={`rounded-md px-1 py-3 text-sm font-medium min-[23rem]:px-2 transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:px-3 ${
                  active
                    ? 'bg-accent/50 text-foreground underline decoration-primary decoration-2 underline-offset-4'
                    : 'text-muted-foreground'
                }`}
                href={item.href}
                key={item.href}
              >
                {item.compactLabel ? (
                  <>
                    <span className="min-[27rem]:hidden">{item.compactLabel}</span>
                    <span className="hidden min-[27rem]:inline">{item.label}</span>
                  </>
                ) : (
                  item.label
                )}
              </a>
            )
          })}
        </nav>
      </div>
    </header>
  )
}
