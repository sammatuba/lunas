import type { Bilingual } from '@lunas/care-guides'
import { Logo } from '@/components/Logo/Logo'
import { T } from '@/components/T'
import { ThemeSelector } from '@/providers/Theme/ThemeSelector'

export const FOOTER_NAV_ITEMS: ReadonlyArray<{ href: string; label: Bilingual }> = [
  { href: '/categories', label: { en: 'All kinds of care', fil: 'Lahat ng serbisyo' } },
  { href: '/regions', label: { en: 'Browse by region', fil: 'Hanapin ayon sa rehiyon' } },
  { href: '/about', label: { en: 'Where the data comes from', fil: 'Saan galing ang datos' } },
  { href: '/privacy', label: { en: 'Privacy', fil: 'Privacy' } },
  { href: '/terms', label: { en: 'Terms', fil: 'Mga tuntunin' } },
  { href: '/mcp-server', label: { en: 'For AI apps (MCP)', fil: 'Para sa AI apps (MCP)' } },
]

export function Footer() {
  return (
    <footer className="mt-auto border-t border-border bg-foreground text-background [--ring:var(--background)] dark:[--ring:var(--primary)] dark:bg-card dark:text-foreground">
      <div className="container grid gap-8 py-10 md:grid-cols-[1fr_auto]">
        <div className="flex max-w-md flex-col gap-3">
          <a className="flex min-h-11 items-center" href="/">
            <Logo />
          </a>
          <p className="opacity-85">
            <T
              en="Lunas is a free public guide to health facilities in the Philippines, made from DOH and PhilHealth records. It is not a government website and not a doctor."
              fil="Ang Lunas ay libreng gabay sa mga pagamutan sa Pilipinas, mula sa mga record ng DOH at PhilHealth. Hindi ito website ng gobyerno at hindi ito doktor."
            />
          </p>
          <p className="opacity-85">
            <T
              en="No account. No tracking. Your exact location stays on your phone."
              fil="Walang account. Walang tracking. Nananatili sa phone mo ang eksaktong lokasyon mo."
            />
          </p>
          <p className="opacity-85">
            <T en="Made by" fil="Gawa ni" />{' '}
            <a className="underline" href="https://sammatuba.com">
              Sam Matuba
            </a>
          </p>
        </div>
        <div className="flex flex-col items-start gap-4">
          <nav aria-label="Footer" className="flex flex-col">
            {FOOTER_NAV_ITEMS.map((item) => (
              <a
                className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
                href={item.href}
                key={item.href}
              >
                <T {...item.label} />
              </a>
            ))}
          </nav>
          <ThemeSelector />
        </div>
      </div>
    </footer>
  )
}
