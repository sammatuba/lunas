import { type Bilingual, GUIDE_WORDS, type Source } from '@lunas/care-guides'
import { ExternalLink } from 'lucide-react'
import { T } from '@/components/T'

function dateIn(date: string, language: 'en-PH' | 'fil-PH'): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(date),
  )
}

/** The official pages behind a guide, and the day we last read them. */
export function SourceList({
  checked,
  heading,
  note,
  sources,
}: {
  checked: string
  heading: Bilingual
  note?: Bilingual
  sources: readonly Source[]
}) {
  return (
    <section aria-labelledby="sources-heading" className="mt-10 max-w-prose">
      <h2 className="text-xl" id="sources-heading">
        <T {...heading} />
      </h2>
      <p className="mt-1 text-muted-foreground">
        <T {...GUIDE_WORDS.checked} />:{' '}
        <T en={dateIn(checked, 'en-PH')} fil={dateIn(checked, 'fil-PH')} />.{' '}
        {note ? <T {...note} /> : null}
      </p>
      <ul className="mt-2">
        {sources.map((source) => (
          <li key={source.url}>
            <a
              className="inline-flex min-h-11 items-center gap-2 py-1 text-primary underline underline-offset-4 hover:no-underline"
              href={source.url}
              rel="noopener noreferrer"
              target="_blank"
            >
              <span>{source.label}</span>
              <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
