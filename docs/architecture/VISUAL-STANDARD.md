# Visual standard (open design, v1)

Status: Accepted (2026-09-13)
Owner: sammatuba
Applies to: all `(frontend)` surfaces of every app; `@repo/maps` takes these
values indirectly through CSS variables and must not hardcode app hues.

Raised from the 2026-09-13 open-design review of the composed apps. The
referenced `~/.agents/skills/opendesign-headless` skill was not present on this
machine, so this standard is grounded directly in WCAG 2.2 AA and the
repository's product intents. It is the acceptance bar for UI work; the
browser-pass skill and the visual-acceptance judge verify it on rendered pages.

## Why

Both composed apps are functional but render at template-grade quality: a full
shadcn-style `components/ui` kit and lucide-react ship in every app while the
product surfaces bypass them with raw elements and hardcoded colors
(`bg-black text-white` buttons, raw `green-500/amber-700/red-700` statuses).
Muted text fails AA contrast (3.3:1), focus rings are nearly invisible
(70.8% lightness gray), and headings carry no weight. The missions — a
consumer-first public-health discovery site and a public booking preview —
demand calm, trustworthy, high-legibility presentation.

## Rules

1. **Tokens only.** Product UI colors come from the semantic token set
   (`background/foreground/card/muted/accent/primary/secondary/success/warning/
   error/destructive/border/input/ring`) via Tailwind theme classes. No raw
   palette utilities (`bg-black`, `text-white`, `text-amber-700`,
   `text-green-800`), hex, or oklch literals in components. The admin bar and
   code blocks are exempt.
2. **Contrast AA (WCAG 2.2 1.4.3/1.4.11).** Body text ≥ 4.5:1, large text ≥ 3:1,
   interactive-control boundaries (inputs, selects, checkboxes) ≥ 3:1 against
   the adjacent surface — in both light and dark themes. Decorative card
   boundaries are exempt from the 3:1 bar (WCAG exempts pure decoration) but
   must stay perceptible; photo-overlay hero text may use white over a
   gradient scrim covering the full image, like the admin bar and code blocks.
   `muted-foreground` must pass for the `text-sm` sizes it is used at.
3. **Type carries hierarchy.** Headings weigh 600–650 and track tight; no
   normal-weight h1. One display scale for landing heroes (text-4xl→5xl);
   section headings text-lg/xl semibold; body 400 with 1.6 leading; captions
   ≥ text-xs only for metadata, never for actions. Prose measure ≤ 75ch
   (`max-w-prose` on long copy).
4. **One interactive vocabulary.** Buttons use `components/ui` `Button`
   (variants default/outline/ghost/destructive, h-10 default, h-11 for primary
   CTAs). Inputs/Selects use the `ui` primitives at h-11 with visible labels.
   Link-styled affordances are reserved for inline text links.
5. **Every control has states.** Hover, focus-visible (≥ 2px ring in
   `--ring`, offset 2px, ≥ 3:1), active, disabled. Selected items pair a
   `ring-2 ring-ring` with an `bg-accent/50` wash and a text/icon cue — never
   color alone (2.4.13, 1.4.1).
6. **Touch targets.** Primary mobile actions ≥ 44px; all interactive targets ≥
   24px (2.5.8). Card action rows keep ≥ h-9 targets with generous spacing.
7. **Icons with meaning.** lucide-react icons at size-4 (inline) / size-5
   (feature), always paired with text or an accessible label; status colors
   always pair with text.
8. **Statuses are token states.** Success/warning/error/destructive render as
   `border-<token>/40 + bg-<token>/10 + text-<token>` on their theme-adjusted
   tokens, with an icon and a heading in bookings/forms. Async surfaces state
   loading, empty, and error with a next action; dynamic status lives in
   `aria-live="polite"`.
9. **Calm surfaces.** Cards: `bg-card border shadow-xs rounded-lg`, padding ≥
   16px, hover raises border strength. Overlays only may use `shadow-lg`.
   Radius comes from the `--radius` scale. No gradient or decorative noise.
10. **Motion.** Transitions 150–300ms; anything ambient honors
    `prefers-reduced-motion` (the maps package already does; keep it).
11. **Identity per app, tokens for packages.** Each app owns one accent hue
    applied through tokens (below); pages, cards, and CTAs must read as one
    product. Reusable packages consume only CSS variables and never name an
    app's hue.
12. **No new runtime weight for decoration.** Icons come from the existing
    lucide-react dependency (tree-shaken); no new dependencies, fonts, or
    imagery are introduced for visuals. Perf budgets re-ratchet only after a
    deliberate acceptance.
13. **Registry values render verbatim.** Names, addresses, and recorded fields
    from official artifacts are presented exactly as captured — no casing
    transforms, re-punctuation, or "improvements". Where that produces
    full-capital registry entries, the design answers with hierarchy, spacing,
    and weight, never by editing the value. This rule outranks the aesthetic
    preferences in rules 3 and 9; the e2e suites pin it.

## App identity tokens

Historical record: both apps below merged into `health-facility-finder`
(2026-11-12); the surviving app's `globals.css` is the live identity.

| Token | doh-hospital-finder (teal) | animal-bite-centers (amber) |
| --- | --- | --- |
| `--primary` light | `oklch(46% 0.075 195deg)` | `oklch(46% 0.11 55deg)` |
| `--primary-foreground` light | `oklch(98.5% 0 0deg)` | `oklch(98.5% 0 0deg)` |
| `--primary` dark | `oklch(78% 0.09 195deg)` | `oklch(78% 0.12 70deg)` |
| `--primary-foreground` dark | `oklch(20% 0.02 195deg)` | `oklch(21% 0.04 70deg)` |
| `--ring` | `var(--primary)` | `var(--primary)` |
| `--muted-foreground` light | `oklch(44.5% 0 0deg)` (≥ 4.5:1) | same |
| `--muted-foreground` dark | `oklch(74% 0 0deg)` | same |

Footer/admin chrome uses tokens (`bg-foreground text-background`) instead of
raw black. Both themes are first-class: every token change is checked dark.

## Review checklist (browser-pass + judge)

- Landing: hero hierarchy readable at arm's length; CTA row uses Button; no
  raw-color controls; suggestions dropdown has hover + active + focus states.
- Cards: name/type/meta hierarchy, capability or booking badge as token state,
  actions as buttons with icons, selected state non-color-cued.
- Index: filters aligned h-11, counts visible, empty state offers next action.
- Detail: definition-list facts, contact rows iconified, attribution block
  visually separate (dhf criterion 11 / abc registry-claims invariant).
- Booking (abc): phase banners as token states; slot buttons selected state;
  submit Button lg; consent text legible.
- Both themes: repeat the pass with `[data-theme='dark']`; no token pair may
  drop below AA.
- Perf: app perf lane stays within ratcheted budgets; ratchet only on
  acceptance.
