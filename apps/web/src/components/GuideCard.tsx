import type { CareGuide } from '@lunas/care-guides'
import { ChevronRight } from 'lucide-react'
import { Pictogram } from '@/components/Pictogram'
import { T } from '@/components/T'

export function GuideCard({ guide }: { guide: CareGuide }) {
  return (
    <a
      className="flex h-full items-center gap-4 rounded-xl border border-border bg-card p-4 transition-colors hover:border-need"
      data-hue={guide.hue}
      href={`/benefits/${guide.slug}`}
    >
      <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-need text-white">
        <Pictogram className="size-10" sign={guide.sign} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xl font-bold leading-snug">
          <T {...guide.title} />
        </span>
        <span className="mt-0.5 block text-muted-foreground">
          <T {...guide.hook} />
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-need-ink" />
    </a>
  )
}
