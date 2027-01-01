import type { Bilingual, Sign } from '@lunas/care-guides'
import { HeaderClient, TabBar } from './Component.client'

export interface NavItem {
  href: string
  label: Bilingual
  sign: Sign
  /** Paths that belong to this place, for showing where the visitor is. */
  covers: readonly string[]
}

/** The three things people come for. Everything else is in the footer. */
export const NAV_ITEMS: readonly NavItem[] = [
  {
    href: '/',
    label: { en: 'Find care', fil: 'Magpagamot' },
    sign: 'hospital',
    covers: ['/categories', '/regions', '/facilities'],
  },
  {
    href: '/benefits',
    label: { en: 'Free help', fil: 'Libreng tulong' },
    sign: 'card',
    covers: ['/benefits'],
  },
  {
    href: '/emergency',
    label: { en: 'Emergency', fil: 'Emergency' },
    sign: 'emergency',
    covers: ['/emergency'],
  },
]

export function Header() {
  return <HeaderClient navItems={NAV_ITEMS} />
}

export function BottomBar() {
  return <TabBar navItems={NAV_ITEMS} />
}
