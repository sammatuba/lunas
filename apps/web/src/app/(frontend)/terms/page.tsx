import type { Metadata } from 'next/types'
import { JsonLd } from '@/components/JsonLd'
import { PageHead } from '@/components/PageHead'
import { T } from '@/components/T'
import { buildBreadcrumbJsonLd, siteUrl } from '@/utilities/facilitySeo'

export default function TermsOfServicePage() {
  const base = siteUrl()

  return (
    <main className="pb-24">
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            { name: 'Terms of Service', path: '/terms' },
          ],
          base,
        )}
      />

      <PageHead title={<T en="Terms" fil="Mga tuntunin" />}>
        <T
          en="Lunas is a free guide. It is not a doctor, not PhilHealth and not a government website. Call the facility before you go. In an emergency, call 911."
          fil="Libreng gabay ang Lunas. Hindi ito doktor, hindi PhilHealth at hindi website ng gobyerno. Tumawag muna sa pagamutan bago pumunta. Kung emergency, tumawag sa 911."
        />
        <span className="mt-2 block text-base">Last updated: January 1, 2027</span>
      </PageHead>

      <div
        className="container space-y-8 *:max-w-3xl pt-10 leading-relaxed text-muted-foreground"
        lang="en"
      >
        <section className="space-y-2">
          <h2 className="text-2xl text-foreground">
            1. Informational directory only — not medical advice
          </h2>
          <p>
            Lunas provides public directory information mirroring captured snapshots of official
            Philippine Department of Health (DOH NHFR) and PhilHealth accredited-facility lists.
            Lunas is not a medical provider, emergency dispatch service, or government agency. In a
            medical emergency, call 911 or go directly to the nearest emergency room.
          </p>
          <p>
            The{' '}
            <a className="text-foreground underline underline-offset-4" href="/benefits">
              benefit guides
            </a>{' '}
            and the{' '}
            <a className="text-foreground underline underline-offset-4" href="/emergency">
              emergency page
            </a>{' '}
            are plain-language summaries. Each one links to its official sources and shows the day
            we last checked them. The official text decides what you are entitled to.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl text-foreground">2. Snapshot accuracy &amp; verification</h2>
          <p>
            Registry snapshots reflect official records as of the capture timestamps documented on{' '}
            <a className="text-foreground underline underline-offset-4" href="/about">
              Data provenance
            </a>
            . Facility contact details, operating hours, bed availability, and PhilHealth
            accreditation renewals can change between official publications. Always contact the
            facility directly to confirm services and accreditation before traveling.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl text-foreground">3. Acceptable use of web &amp; MCP endpoints</h2>
          <p>
            Look up a facility for free here or through the read-only MCP tools. Links, reviews and
            brief quotes with credit are welcome. When answering a question, name Lunas, link to the
            facility page and cite the official source. Please respect the service limits.
          </p>
          <p>
            For bulk records, go to the{' '}
            <a className="underline" href="/about">
              official registries
            </a>
            . Their records and public facts keep their own terms. Sam Matuba reserves rights in the
            original code, design and protectable selection and arrangement of this directory.
            Please{' '}
            <a className="underline" href="mailto:jscmatuba@gmail.com">
              ask first
            </a>{' '}
            before copying those elements, extracting or mirroring the compiled directory,
            republishing it or using it for model training. Existing licenses and legal exceptions
            still apply. Read the{' '}
            <a className="underline" href="/LICENSE.txt">
              full terms for reuse
            </a>
            .
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl text-foreground">4. No warranty</h2>
          <p>
            Lunas is provided &ldquo;as is&rdquo; without warranties of completeness, uninterrupted
            availability, or fitness for a particular medical or legal purpose. Official records
            remain the authority of the Philippine Department of Health and PhilHealth.
          </p>
        </section>
      </div>
    </main>
  )
}

export function generateMetadata(): Metadata {
  return {
    title: 'Terms of Service',
    description:
      'Terms of service for the Lunas Philippine health facility directory and remote MCP server.',
    alternates: {
      canonical: '/terms',
    },
  }
}
