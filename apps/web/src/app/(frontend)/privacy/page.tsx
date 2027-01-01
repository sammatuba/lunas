import type { Metadata } from 'next/types'
import { JsonLd } from '@/components/JsonLd'
import { PageHead } from '@/components/PageHead'
import { T } from '@/components/T'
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

      <PageHead title={<T en="Privacy" fil="Privacy" />}>
        <T
          en="We do not know who you are. No account, no tracking, no ads. Your exact location stays on your phone."
          fil="Hindi namin alam kung sino ka. Walang account, walang tracking, walang ads. Nananatili sa phone mo ang eksaktong lokasyon."
        />
        <span className="mt-2 block text-base">Last updated: January 1, 2027</span>
      </PageHead>

      <div
        className="container space-y-8 *:max-w-3xl pt-10 leading-relaxed text-muted-foreground"
        lang="en"
      >
        <section className="space-y-2">
          <h2 className="text-2xl text-foreground">1. No accounts or tracking</h2>
          <p>
            Lunas (<span className="font-mono text-foreground">lunas.sammatuba.com</span>) is a
            public-good directory and read-only Model Context Protocol (MCP) server for official
            Philippine health facility records. We do not offer user accounts, set advertising or
            analytics cookies, sell personal information, or build user profiles.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl text-foreground">2. Web search &amp; browser geolocation</h2>
          <p>
            Search sends the words you type, as you type them, and the filters you choose to Lunas
            to find matching facilities. Please leave out names of patients and personal medical
            details. Lunas does not save searches in a database. You need an internet connection for
            new searches.
          </p>
          <p>
            Cloudflare runs our servers. It sees your IP address and the address of each page you
            open, which can include a search. Lunas uses the IP address to limit how many searches
            one connection makes. Request logs are kept for a limited time to keep the site working
            and to stop abuse.
          </p>
          <p>
            If you tap &ldquo;Near me&rdquo;, your browser finds your city and ranks facilities by
            distance. Your GPS coordinates stay on your device. The search sends the name of the
            city. Requests for groups of facilities and map tiles can indicate a general area.
            Directions links open Google Maps with the facility&rsquo;s map location, or its name
            and town. Google Maps may ask for your starting point.
          </p>
          <p>
            Your browser keeps three settings on your device: your language, your theme and, until
            you close the tab, the city you chose. It also saves the emergency page, the home page
            and the benefit guides, so that they open without a signal. These copies are the same on
            every phone and do not show what you looked up. &ldquo;Listen&rdquo; uses only a voice
            that your browser lists as installed on your device. Lunas does not send the text to a
            speech service.
          </p>
          <p className="text-foreground">
            <T
              en="Does someone else use this phone? The browser history keeps the address and title of each search and each facility page you open. They can show the kind of care, the city and the facility. Use a private (incognito) tab, or delete them from the history when you finish. Calls stay in the phone’s call list, and directions can stay in Google Maps."
              fil="May iba bang gumagamit ng phone na ito? Naiiwan sa history ng browser ang address at pamagat ng bawat hinanap mo at ng bawat pagamutang binuksan mo. Puwedeng makita roon ang uri ng serbisyo, ang lungsod at ang pagamutan. Gumamit ng private (incognito) tab, o burahin ang mga ito sa history pagkatapos. Naiiwan ang mga tawag sa call list ng phone, at puwedeng maiwan ang direksyon sa Google Maps."
            />
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl text-foreground">3. Remote MCP server requests</h2>
          <p>
            When an AI client (such as ChatGPT, Claude, or Gemini) calls the Lunas MCP endpoint (
            <span className="font-mono text-foreground">/mcp</span>), the request contains only the
            tool parameters supplied by that client (for example, a search keyword, category,
            region, guide topic, or coordinate pair for nearest-facility ranking). Lunas does not
            require authentication or personal identifiers, and does not persist user queries in a
            database. As on the website, Cloudflare sees the IP address of the caller, and request
            logs are kept for a limited time for reliability and abuse protection.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl text-foreground">4. Public registry data</h2>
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
