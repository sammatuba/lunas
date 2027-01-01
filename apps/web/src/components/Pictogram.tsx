import type { Sign } from '@lunas/care-guides'
import { cn } from '@/utilities/ui'

/** A sign from public/pictograms.svg. Always sits beside words, never alone. */
export function Pictogram({ sign, className }: { sign: Sign; className?: string }) {
  return (
    <svg aria-hidden="true" className={cn('size-8 shrink-0', className)} focusable="false">
      <use href={`/pictograms.svg#${sign}`} />
    </svg>
  )
}
