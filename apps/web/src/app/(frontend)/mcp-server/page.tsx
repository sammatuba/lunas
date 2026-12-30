import { CheckCircle2, ShieldCheck, Terminal } from 'lucide-react'
import type { Metadata } from 'next/types'
import { JsonLd } from '@/components/JsonLd'
import { buildBreadcrumbJsonLd, MCP_ENDPOINT_URL, siteUrl } from '@/utilities/facilitySeo'

const MCP_TOOLS = [
  {
    name: 'search_facilities',
    summary:
      'Search 15,100+ Philippine facilities by free text, care category, alias-aware region (e.g. NCR, Metro Manila, CALABARZON), province, city/municipality, ownership, or hospital level.',
  },
  {
    name: 'get_facility',
    summary:
      'Fetch one complete registry record by its facility ID, showing the DOH and PhilHealth values where both record it, with its canonical Lunas citation URL.',
  },
  {
    name: 'find_facilities_near',
    summary:
      'Rank coordinate-bearing DOH NHFR hospitals and animal bite treatment centers by great-circle distance from any Philippine latitude/longitude.',
  },
  {
    name: 'list_categories',
    summary:
      'Return all 7 care groups and 26 valid category slugs with live counts and directory URLs.',
  },
  {
    name: 'registry_summary',
    summary:
      'Return registry totals, coordinate coverage, regional totals, snapshot build timestamp, and full official DOH/PhilHealth provenance.',
  },
] as const

export default function McpServerPage() {
  const base = siteUrl()
  const endpoint = new URL(MCP_ENDPOINT_URL)

  return (
    <main className="pb-24">
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            { name: 'MCP Server', path: '/mcp-server' },
          ],
          base,
        )}
      />

      <section className="border-b border-border/60 bg-primary/5 dark:bg-primary/10">
        <div className="container pb-10 pt-12">
          <div className="max-w-3xl">
            <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <Terminal aria-hidden="true" className="size-3.5" />
              Model Context Protocol · Streamable HTTP
            </p>
            <h1 className="text-4xl font-semibold tracking-tight">Lunas Remote MCP Server</h1>
            <p className="mt-4 max-w-prose text-lg leading-relaxed text-muted-foreground">
              Connect ChatGPT, Claude, Gemini, Cursor, or any MCP-compatible AI assistant directly
              to the official Philippine DOH NHFR and PhilHealth health facility dataset —
              read-only, public, zero-auth, and citation-backed.
            </p>
          </div>
        </div>
      </section>

      <div className="container max-w-4xl space-y-12 pt-10">
        <section aria-labelledby="endpoint-heading">
          <h2 className="mb-3 text-2xl font-semibold" id="endpoint-heading">
            Connection details
          </h2>
          <dl className="grid gap-3 rounded-lg border border-border bg-card p-5 text-sm shadow-xs">
            <div className="grid gap-1 sm:grid-cols-[12rem_1fr]">
              <dt className="text-muted-foreground">MCP Endpoint</dt>
              <dd className="break-all font-mono font-medium text-primary">{MCP_ENDPOINT_URL}</dd>
            </div>
            <div className="grid gap-1 sm:grid-cols-[12rem_1fr]">
              <dt className="text-muted-foreground">Transport</dt>
              <dd>Streamable HTTP (JSON-RPC 2.0 over POST)</dd>
            </div>
            <div className="grid gap-1 sm:grid-cols-[12rem_1fr]">
              <dt className="text-muted-foreground">Authentication</dt>
              <dd>None (public, strictly read-only registry data)</dd>
            </div>
            <div className="grid gap-1 sm:grid-cols-[12rem_1fr]">
              <dt className="text-muted-foreground">Server Card</dt>
              <dd className="break-all font-mono">
                <a
                  className="underline underline-offset-4"
                  href="/.well-known/mcp/server-card.json"
                >
                  {base}/.well-known/mcp/server-card.json
                </a>
              </dd>
            </div>
            <div className="grid gap-1 sm:grid-cols-[12rem_1fr]">
              <dt className="text-muted-foreground">AI Discovery Index</dt>
              <dd className="break-all font-mono">
                <a className="underline underline-offset-4" href="/llms.txt">
                  {base}/llms.txt
                </a>
                {' · '}
                <a className="underline underline-offset-4" href="/llms-full.txt">
                  {base}/llms-full.txt
                </a>
              </dd>
            </div>
          </dl>
        </section>

        <section aria-labelledby="clients-heading">
          <h2 className="mb-3 text-2xl font-semibold" id="clients-heading">
            Install in ChatGPT, Claude, Gemini &amp; MCP clients
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-border bg-card p-5 shadow-xs">
              <h3 className="font-semibold">Claude &amp; ChatGPT</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Add a custom remote MCP connector pointing to{' '}
                <code className="font-mono wrap-anywhere text-foreground">
                  {endpoint.origin}
                  <wbr />
                  {endpoint.pathname}
                </code>{' '}
                with no authentication. All 5 tools expose explicit read-only annotations (
                <code className="font-mono">readOnlyHint: true</code>).
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-5 shadow-xs">
              <h3 className="font-semibold">Gemini CLI</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Install the Lunas Gemini extension directly from GitHub:
              </p>
              <pre className="mt-2 rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap wrap-anywhere">
                gemini extensions install https://github.com
                <wbr />
                /sammatuba/lunas
              </pre>
            </div>
          </div>
          <div className="mt-4 rounded-lg border border-border bg-card p-5 shadow-xs">
            <h3 className="font-semibold">Generic MCP client config (JSON)</h3>
            <pre className="mt-2 rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap wrap-anywhere">
              {JSON.stringify(
                {
                  mcpServers: {
                    lunas: {
                      type: 'http',
                      url: MCP_ENDPOINT_URL,
                    },
                  },
                },
                null,
                2,
              )}
            </pre>
          </div>
        </section>

        <section aria-labelledby="tools-heading">
          <h2 className="mb-3 text-2xl font-semibold" id="tools-heading">
            Exposed tools (5 read-only)
          </h2>
          <ul className="space-y-3">
            {MCP_TOOLS.map((tool) => (
              <li className="rounded-lg border border-border bg-card p-4 shadow-xs" key={tool.name}>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="font-mono text-sm font-semibold text-primary">{tool.name}</code>
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    <CheckCircle2 aria-hidden="true" className="size-3" />
                    read-only · idempotent
                  </span>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {tool.summary}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>
            Every MCP response takes its values from official DOH NHFR and PhilHealth snapshots and
            cites canonical facility URLs on Lunas. Review our{' '}
            <a className="underline underline-offset-4" href="/about">
              data provenance
            </a>
            ,{' '}
            <a className="underline underline-offset-4" href="/privacy">
              privacy policy
            </a>
            , and{' '}
            <a className="underline underline-offset-4" href="/terms">
              terms of service
            </a>
            .
          </span>
        </p>
      </div>
    </main>
  )
}

export function generateMetadata(): Metadata {
  return {
    title: 'MCP Server',
    description:
      'Connect ChatGPT, Claude, Gemini, or any MCP client to Lunas (https://lunas.sammatuba.com/mcp) to search 15,100+ official Philippine DOH NHFR and PhilHealth health facilities.',
    alternates: {
      canonical: '/mcp-server',
    },
  }
}
