import { EMERGENCY_NUMBER } from '@lunas/care-guides'
import { ChevronRight, Phone } from 'lucide-react'
import { T } from '@/components/T'

/** Always the first thing on the home page. One tap calls. */
export function EmergencyStrip() {
  return (
    <div className="bg-need text-white" data-hue="red">
      <div className="container flex items-stretch justify-between gap-2">
        <a
          className="flex min-h-14 flex-1 items-center gap-2.5 text-lg font-extrabold leading-tight focus-visible:-outline-offset-2 focus-visible:outline-white sm:flex-none"
          href={`tel:${EMERGENCY_NUMBER}`}
        >
          <Phone aria-hidden="true" className="size-6 shrink-0" />
          <span>
            Emergency?{' '}
            <span className="whitespace-nowrap">
              <T en={`Call ${EMERGENCY_NUMBER}`} fil={`Tawag sa ${EMERGENCY_NUMBER}`} />
            </span>
          </span>
        </a>
        <a
          className="flex min-h-14 items-center gap-1 text-right font-bold leading-tight underline underline-offset-4 focus-visible:-outline-offset-2 focus-visible:outline-white"
          href="/emergency"
        >
          <T en="Danger signs" fil="Senyales ng panganib" />
          <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
        </a>
      </div>
    </div>
  )
}
