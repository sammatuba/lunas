import { careNeed } from '@lunas/care-guides'
import { NeedTile } from '@/components/NeedTile'
import { PageHead } from '@/components/PageHead'
import { T } from '@/components/T'

export default function NotFound() {
  return (
    <main className="pb-16">
      <PageHead
        sign="hospital"
        title={<T en="This page is not here" fil="Wala rito ang pahinang ito" />}
      >
        <T
          en="The link may be old. Tap what you need instead."
          fil="Baka luma na ang link. Pindutin na lang ang kailangan mo."
        />
      </PageHead>
      <ul className="container grid grid-cols-2 gap-3 pt-6 md:grid-cols-4">
        {['hospital', 'animal-bite', 'yakap', 'gamot'].map((slug) => {
          const need = careNeed(slug)
          return need ? (
            <li key={slug}>
              <NeedTile need={need} />
            </li>
          ) : null
        })}
      </ul>
    </main>
  )
}
