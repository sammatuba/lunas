import type { Bilingual } from '@lunas/care-guides'

/**
 * One line of text in English and Filipino. Both are in the HTML; globals.css
 * shows the visitor's language. The space keeps the two apart when a reader or
 * an AI agent extracts the plain text; it sits inside the hidden part, so no
 * gap shows before a comma or a full stop.
 */
export function T({ en, fil }: Bilingual) {
  if (en === fil) return en
  return (
    <>
      <span data-l="en" lang="en">
        {en}
      </span>
      <span data-l="fil" lang="fil">
        {' '}
        {fil}
      </span>
    </>
  )
}
