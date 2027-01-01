import type { Metadata } from 'next'
import RootLayout, { metadata as site } from './(frontend)/layout'
import NotFound from './(frontend)/not-found'

// The host shows this page for every dead link. The layout lives in a route
// group, so without this file Next would show its own bare English page.
export const metadata: Metadata = { ...site, title: 'This page is not here — Lunas' }

export default function GlobalNotFound() {
  return (
    <RootLayout>
      <NotFound />
    </RootLayout>
  )
}
