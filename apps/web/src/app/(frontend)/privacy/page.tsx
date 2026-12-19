import type { Metadata } from 'next/types'
import { JsonLd } from '@/components/JsonLd'
import { buildBreadcrumbJsonLd, siteUrl } from '@/utilities/facilitySeo'

export default function PrivacyPolicyPage() {
  const base = siteUrl()

  return (
    <main className="pb-24">
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            { name: 'Privacy Policy', path: '/privacy' },
          ],
          base,
        )}
      />

      <section className="border-b border-border/60 bg-primary/5 dark:bg-primary/10">
        <div className="container pb-8 pt-12">
          <div className="max-w-3xl">
            <h1 className="text-4xl font-semibold tracking-tight">Privacy Policy</h1>
            <p className="mt-3 text-sm text-muted-foreground">Last updated: December 19, 2026</p>
          </div>
        </div>
      </section>

      <div className="container max-w-3xl space-y-8 pt-10 text-sm leading-relaxed text-muted-foreground">
        <section className="space-y-2">
          <h2 className="text-xl font-semibold text-foreground">1. No accounts or tracking</h2>
          <p>
            Lunas (<span className="font-mono text-foreground">lunas.sammatuba.com</span>) is a
            public-good directory and read-only Model Context Protocol (MCP) server for official
            Philippine health facility records. We do not offer user accounts, set advertising or
            analytics cookies, sell personal information, or build user profiles.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold text-foreground">
            2. Web search &amp; browser geolocation
          </h2>
          <p>
            On the Lunas website, facility search and distance ranking execute entirely inside your
            browser using DuckDB-WASM over a static Parquet file. When you optionally grant browser
            location permission to rank nearby facilities, your coordinates remain strictly on your
            device and are never transmitted to Lunas servers.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold text-foreground">3. Remote MCP server requests</h2>
          <p>
            When an AI client (such as ChatGPT, Claude, or Gemini) calls the Lunas MCP endpoint (
            <span className="font-mono text-foreground">/mcp</span>), the request contains only the
            tool parameters supplied by that client (for example, a search keyword, category,
            region, or coordinate pair for nearest-facility ranking). Lunas does not require
            authentication or personal identifiers, and does not persist user queries in a database.
            Standard edge infrastructure logs (Cloudflare Workers) may transiently record aggregate
            operational telemetry for reliability and abuse protection.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold text-foreground">4. Public registry data</h2>
          <p>
            All facility names, addresses, phone numbers, emails, and websites published in Lunas
            originate from official public Philippine Department of Health (DOH NHFR) and PhilHealth
            registries. See{' '}
            <a className="text-foreground underline underline-offset-4" href="/about">
              Data provenance
            </a>{' '}
            for source URLs, retrieval dates, and SHA-256 receipts.
          </p>
        </section>
      </div>
    </main>
  )
}

export function generateMetadata(): Metadata {
  return {
    title: 'Privacy Policy',
    description:
      'Privacy policy for Lunas web directory and remote MCP server: zero accounts, zero tracking cookies, and on-device browser geolocation.',
    alternates: {
      canonical: '/privacy',
    },
  }
}
