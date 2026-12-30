import React from 'react'

import { HeaderClient } from './Component.client'

export const NAV_ITEMS = [
  { href: '/', label: 'Facilities' },
  { href: '/categories', label: 'Categories' },
  { href: '/mcp-server', label: 'MCP' },
  { href: '/about', label: 'Data provenance', compactLabel: 'Sources' },
] as const

export const FOOTER_NAV_ITEMS = [
  { href: '/', label: 'Facilities' },
  { href: '/categories', label: 'Categories' },
  { href: '/regions', label: 'Regions' },
  { href: '/mcp-server', label: 'MCP Server' },
  { href: '/about', label: 'Data provenance' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
] as const

export function Header() {
  return <HeaderClient navItems={NAV_ITEMS} />
}
