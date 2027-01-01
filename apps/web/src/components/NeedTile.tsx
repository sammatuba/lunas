import type { CareNeed } from '@lunas/care-guides'
import { Pictogram } from '@/components/Pictogram'
import { T } from '@/components/T'

/**
 * A big coloured sign for one need. The link works without scripts; with them,
 * data-need lets the search open in place and keep the chosen city.
 */
export function NeedTile({ need, href }: { need: CareNeed; href?: string }) {
  return (
    <a
      className="flex h-full flex-col justify-between gap-2 rounded-xl bg-need p-3 text-white transition-[filter] hover:brightness-110 active:brightness-90 sm:p-4"
      data-hue={need.hue}
      data-need={need.slug}
      href={href ?? `/categories/${need.slug}`}
    >
      <Pictogram className="-ml-1 size-12 sm:size-14" sign={need.sign} />
      <span className="min-w-0 wrap-anywhere">
        <span className="block text-xl font-extrabold leading-tight">
          <T {...need.name} />
        </span>
        <span className="mt-0.5 block leading-snug">
          <T {...need.hint} />
        </span>
      </span>
    </a>
  )
}
