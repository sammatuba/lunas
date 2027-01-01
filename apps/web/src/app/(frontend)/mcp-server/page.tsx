import { CheckCircle2, ShieldCheck } from 'lucide-react'
import type { Metadata } from 'next/types'
import { JsonLd } from '@/components/JsonLd'
import { PageHead } from '@/components/PageHead'
import { T } from '@/components/T'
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
      'Return all 26 care categories with their plain English and Filipino names, the everyday words that mean them, live counts and directory URLs.',
  },
  {
    name: 'get_care_guide',
    summary:
      'Return a sourced plain-language guide in English or Filipino: free medicine (GAMOT), check-ups (YAKAP), hospital bills, dialysis, childbirth, animal bites and more, or the emergency numbers and danger signs.',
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

      <PageHead title={<T en="Lunas for AI apps" fil="Lunas para sa AI apps" />}>
        Connect ChatGPT, Claude, Gemini, Cursor or any other MCP client to the official DOH and
        PhilHealth facility records and to the Lunas benefit guides. Public, read-only, no sign-in,
        and every answer has a link to cite.
      </PageHead>

      <div className="container space-y-12 pt-10 *:max-w-4xl" lang="en">
        <section aria-labelledby="endpoint-heading">
          <h2 className="mb-3 text-2xl" id="endpoint-heading">
            Connection details
          </h2>
          <dl className="grid gap-3 rounded-xl border border-border bg-card p-5">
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
          <h2 className="mb-3 text-2xl" id="clients-heading">
            Install in ChatGPT, Claude, Gemini &amp; MCP clients
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-border bg-card p-5">
              <h3 className="text-lg">Claude &amp; ChatGPT</h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">
                Add a custom remote MCP connector pointing to{' '}
                <code className="font-mono wrap-anywhere text-foreground">
                  {endpoint.origin}
                  <wbr />
                  {endpoint.pathname}
                </code>{' '}
                with no authentication. All {MCP_TOOLS.length} tools expose explicit read-only
                annotations (<code className="font-mono">readOnlyHint: true</code>).
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-5">
              <h3 className="text-lg">Gemini CLI</h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">
                Install the Lunas Gemini extension directly from GitHub:
              </p>
              <pre className="mt-2 rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap wrap-anywhere">
                gemini extensions install https://github.com
                <wbr />
                /sammatuba/lunas
              </pre>
            </div>
          </div>
          <div className="mt-4 rounded-lg border border-border bg-card p-5">
            <h3 className="text-lg">Generic MCP client config (JSON)</h3>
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

        <section aria-labelledby="links-heading">
          <h2 className="mb-3 text-2xl" id="links-heading">
            Links and plain text
          </h2>
          <p className="text-muted-foreground">
            An agent without MCP can send a person straight to a result. The link opens the list and
            asks for the city if none is given.
          </p>
          <dl className="mt-3 grid gap-3 rounded-lg border border-border bg-card p-5">
            {[
              [`${base}/?category=animal-bite`, 'Animal bite centers; the page asks where'],
              [
                `${base}/?category=dialysis&place=cebu-city&owner=Government`,
                'Government dialysis centers in Cebu City',
              ],
              [`${base}/benefits/free-medicine.md`, 'Any guide as Markdown, English and Filipino'],
              [`${base}/emergency.md`, 'Emergency numbers and danger signs as Markdown'],
              [`${base}/data/places.json`, 'Every city, province and region id for ?place='],
            ].map(([link, use]) => (
              <div key={link}>
                <dt className="break-all font-mono text-sm text-primary">{link}</dt>
                <dd className="text-muted-foreground">{use}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="tools-heading">
          <h2 className="mb-3 text-2xl" id="tools-heading">
            Tools ({MCP_TOOLS.length}, all read-only)
          </h2>
          <ul className="space-y-3">
            {MCP_TOOLS.map((tool) => (
              <li className="rounded-lg border border-border bg-card p-4" key={tool.name}>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="font-mono text-sm font-semibold text-primary">{tool.name}</code>
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    <CheckCircle2 aria-hidden="true" className="size-3" />
                    read-only · idempotent
                  </span>
                </div>
                <p className="mt-1.5 leading-relaxed text-muted-foreground">{tool.summary}</p>
              </li>
            ))}
          </ul>
        </section>

        <p className="flex items-start gap-2 text-muted-foreground">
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
    title: 'MCP server for AI apps',
    description:
      'Connect ChatGPT, Claude, Gemini, or any MCP client to Lunas (https://lunas.sammatuba.com/mcp) to search 15,100+ official Philippine DOH NHFR and PhilHealth health facilities and sourced benefit guides.',
    alternates: {
      canonical: '/mcp-server',
    },
  }
}
