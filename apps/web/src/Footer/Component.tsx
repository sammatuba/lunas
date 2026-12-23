import React from 'react'
import { Logo } from '@/components/Logo/Logo'
import { FOOTER_NAV_ITEMS } from '@/Header/Component'
import { ThemeSelector } from '@/providers/Theme/ThemeSelector'

export function Footer() {
  return (
    <footer className="mt-auto border-t border-border bg-foreground text-background">
      <div className="container flex flex-col gap-8 py-8 md:flex-row md:justify-between">
        <div className="flex flex-col gap-3">
          <a className="flex items-center" href="/">
            <Logo />
          </a>
          <p className="max-w-sm text-sm text-background/70">
            Lunas is a public-good directory and MCP reference of official Philippine health
            facility records. No accounts, no tracking, no personal data.
          </p>
          <p className="text-sm text-background/70">
            Made by{' '}
            <a className="underline hover:text-background" href="https://sammatuba.com">
              Sam Matuba
            </a>
          </p>
        </div>

        <div className="flex flex-col-reverse items-start gap-4 md:flex-row md:items-center">
          <ThemeSelector />
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
            {FOOTER_NAV_ITEMS.map((item) => (
              <a
                className="text-sm text-background/80 transition-colors hover:text-background"
                href={item.href}
                key={item.href}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  )
}
