'use client'

import { usePathname } from 'next/navigation'
import { Logo } from '@/components/Logo/Logo'
import { Pictogram } from '@/components/Pictogram'
import { T } from '@/components/T'
import { LanguageToggle } from '@/providers/Language/LanguageToggle'
import { cn } from '@/utilities/ui'
import type { NavItem } from './Component'

interface NavProps {
  navItems: readonly NavItem[]
}

function useIsActive() {
  const pathname = usePathname()
  return (item: NavItem) =>
    pathname === item.href || item.covers.some((path) => pathname.startsWith(path))
}

// Internal navigation is plain anchors: the site is a set of prerendered
// documents, so no router payloads are ever fetched.
export function HeaderClient({ navItems }: NavProps) {
  const isActive = useIsActive()
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card">
      <div className="container flex items-center justify-between gap-3 py-1.5">
        <a aria-label="Lunas — home" className="flex min-h-11 items-center rounded-lg" href="/">
          <Logo />
        </a>
        <div className="flex items-center gap-1">
          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            {navItems.map((item) => {
              const active = isActive(item)
              const emergency = item.href === '/emergency'
              return (
                <a
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-bold transition-colors hover:bg-accent',
                    emergency && 'text-destructive',
                    active &&
                      'underline decoration-[3px] underline-offset-8 decoration-current text-primary',
                    active && emergency && 'text-destructive',
                  )}
                  href={item.href}
                  key={item.href}
                >
                  <Pictogram className="size-6" sign={item.sign} />
                  <T {...item.label} />
                </a>
              )
            })}
          </nav>
          <LanguageToggle />
        </div>
      </div>
    </header>
  )
}

export function TabBar({ navItems }: NavProps) {
  const isActive = useIsActive()
  return (
    <nav
      aria-label="Main places"
      data-tab-bar=""
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {navItems.map((item) => {
        const active = isActive(item)
        const emergency = item.href === '/emergency'
        return (
          <a
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex h-16 flex-col items-center justify-center gap-0.5 border-t-4 border-transparent text-sm font-bold',
              emergency ? 'text-destructive' : active ? 'text-primary' : 'text-muted-foreground',
              active && 'border-current',
            )}
            href={item.href}
            key={item.href}
          >
            <Pictogram className="size-7" sign={item.sign} />
            <span>
              <T {...item.label} />
            </span>
          </a>
        )
      })}
    </nav>
  )
}
