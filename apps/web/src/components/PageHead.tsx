import type { Hue, Sign } from '@lunas/care-guides'
import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Pictogram } from '@/components/Pictogram'
import { T } from '@/components/T'

/** The sign above a page: where to go back to, what this is, in its colour. */
export function PageHead({
  back = { href: '/', label: <T en="Find care" fil="Magpagamot" /> },
  children,
  hue = 'teal',
  sign,
  title,
}: {
  back?: { href: string; label: ReactNode }
  children?: ReactNode
  hue?: Hue
  sign?: Sign
  title: ReactNode
}) {
  return (
    <div className="bg-need text-white" data-hue={hue}>
      <div className="container pb-6 pt-2 sm:pb-10">
        <nav aria-label="Breadcrumb">
          <a
            className="-ml-1 inline-flex min-h-11 items-center gap-1.5 pr-2 font-bold underline-offset-4 hover:underline focus-visible:outline-white"
            href={back.href}
          >
            <ArrowLeft aria-hidden="true" className="size-5" />
            {back.label}
          </a>
        </nav>
        <div className="mt-2 flex items-center gap-4 sm:gap-6">
          {sign ? <Pictogram className="size-14 sm:size-20" sign={sign} /> : null}
          <h1 className="min-w-0 text-[1.75rem] font-extrabold wrap-anywhere sm:text-5xl">
            {title}
          </h1>
        </div>
        {children ? (
          <div className="mt-3 max-w-prose text-lg leading-relaxed sm:mt-4 sm:text-xl">
            {children}
          </div>
        ) : null}
      </div>
    </div>
  )
}
