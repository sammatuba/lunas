import { type Bilingual, careNeed } from '@lunas/care-guides'
import type { Metadata } from 'next/types'
import { JsonLd } from '@/components/JsonLd'
import { NeedTile } from '@/components/NeedTile'
import { PageHead } from '@/components/PageHead'
import { T } from '@/components/T'
import { CATEGORY_GROUPS, type CategoryGroupId, FACILITY_CATEGORIES } from '@/utilities/categories'
import { buildBreadcrumbJsonLd, siteUrl } from '@/utilities/facilitySeo'

/** Plain names for the taxonomy's groups. */
const GROUP_NAMES: Record<CategoryGroupId, Bilingual> = {
  hospitals: { en: 'Hospitals', fil: 'Mga ospital' },
  emergency: { en: 'Animal bites and ambulance', fil: 'Ambulansya at kagat ng hayop' },
  everyday: { en: 'Check-ups, medicine, teeth and eyes', fil: 'Checkup, gamot, ngipin at mata' },
  'mother-child': { en: 'Mothers and children', fil: 'Nanay at bata' },
  chronic: { en: 'Long-term illness', fil: 'Mga pangmatagalang sakit' },
  infectious: { en: 'Infections', fil: 'Mga nakakahawang sakit' },
  diagnostics: { en: 'Tests and procedures', fil: 'Mga test at procedure' },
}

export default function CategoriesPage() {
  return (
    <main className="pb-16">
      <JsonLd
        data={buildBreadcrumbJsonLd(
          [
            { name: 'Lunas', path: '/' },
            { name: 'All kinds of care', path: '/categories' },
          ],
          siteUrl(),
        )}
      />
      <PageHead sign="checkup" title={<T en="All kinds of care" fil="Lahat ng serbisyo" />}>
        <T en="Tap what you need." fil="Pindutin ang kailangan mo." />
      </PageHead>
      <div className="container pt-6">
        {CATEGORY_GROUPS.map((group) => (
          <section aria-labelledby={`${group.id}-heading`} className="mb-10" key={group.id}>
            <h2 className="mb-3 text-2xl" id={`${group.id}-heading`}>
              <T {...GROUP_NAMES[group.id]} />
            </h2>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {FACILITY_CATEGORIES.filter((category) => category.group === group.id).map(
                ({ slug }) => {
                  const need = careNeed(slug)
                  return need ? (
                    <li key={slug}>
                      <NeedTile need={need} />
                    </li>
                  ) : null
                },
              )}
            </ul>
          </section>
        ))}
      </div>
    </main>
  )
}

export function generateMetadata(): Metadata {
  return {
    title: 'All kinds of care',
    description:
      'Hospitals, animal bite centers, YAKAP check-up clinics, GAMOT medicine, dialysis, birthing homes, TB, HIV, dental and more in the Philippines, from DOH and PhilHealth records.',
    alternates: { canonical: '/categories' },
  }
}
