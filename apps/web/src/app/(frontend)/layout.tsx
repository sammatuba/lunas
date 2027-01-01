import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import React from 'react'
import { ServiceWorkerRegistrar } from '@/components/ServiceWorkerRegistrar'
import { T } from '@/components/T'
import { Footer } from '@/Footer/Component'
import { BottomBar, Header } from '@/Header/Component'
import { Providers } from '@/providers'
import { InitLanguage } from '@/providers/Language/InitLanguage'
import { InitTheme } from '@/providers/Theme/InitTheme'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import { cn } from '@/utilities/ui'

import './globals.css'
import { getServerSideURL } from '@/utilities/getURL'

// Atkinson Hyperlegible Next, made by the Braille Institute for people with low
// vision: letters that look alike in other fonts are easy to tell apart.
const atkinson = localFont({
  src: '../../fonts/atkinson-hyperlegible-next.woff2',
  variable: '--font-atkinson',
  weight: '200 800',
  display: 'swap',
})

// Let the browser report safe area insets on notched devices.
export const viewport: Viewport = {
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html className={cn(atkinson.variable)} lang="en" suppressHydrationWarning>
      <head>
        <InitTheme />
        <InitLanguage />
        <link href="/favicon.ico" rel="icon" sizes="32x32" />
        <link href="/favicon.svg" rel="icon" type="image/svg+xml" />
      </head>
      <body>
        <a
          className="sr-only z-50 rounded-lg bg-card font-bold focus:not-sr-only focus:fixed focus:p-3 focus:left-3 focus:top-3"
          href="#main"
        >
          <T en="Skip to the main part" fil="Pumunta sa pangunahing bahagi" />
        </a>
        <Providers>
          <Header />
          <div className="flex flex-1 flex-col" id="main">
            {children}
          </div>
          <Footer />
          <BottomBar />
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
