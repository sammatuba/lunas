import { GeistMono } from 'geist/font/mono'
import { GeistSans } from 'geist/font/sans'
import type { Metadata, Viewport } from 'next'
import React from 'react'
import { ServiceWorkerRegistrar } from '@/components/ServiceWorkerRegistrar'
import { Footer } from '@/Footer/Component'
import { Header } from '@/Header/Component'
import { Providers } from '@/providers'
import { InitTheme } from '@/providers/Theme/InitTheme'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import { cn } from '@/utilities/ui'

import './globals.css'
import { getServerSideURL } from '@/utilities/getURL'

// The docked mobile pane pill sits at bottom-[max(0.75rem,env(safe-area-inset-bottom))];
// viewportFit lets the browser report the true inset on notched devices.
export const viewport: Viewport = {
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html className={cn(GeistSans.variable, GeistMono.variable)} lang="en" suppressHydrationWarning>
      <head>
        <InitTheme />
        <link href="/favicon.ico" rel="icon" sizes="32x32" />
        <link href="/favicon.svg" rel="icon" type="image/svg+xml" />
      </head>
      <body>
        <Providers>
          <Header />
          {children}
          <Footer />
        </Providers>
        <ServiceWorkerRegistrar />
      </body>
    </html>
  )
}

export const metadata: Metadata = {
  title: {
    default: 'Lunas',
    template: '%s — Lunas',
  },
  manifest: '/manifest.webmanifest',
  metadataBase: new URL(getServerSideURL()),
  openGraph: mergeOpenGraph(),
  twitter: {
    card: 'summary_large_image',
  },
}
