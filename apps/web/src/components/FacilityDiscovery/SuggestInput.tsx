'use client'

import { type ReactNode, useId, useRef, useState } from 'react'
import { cn } from '@/utilities/ui'

export interface Suggestion {
  key: string
  icon: ReactNode
  label: ReactNode
  detail?: ReactNode
  select: () => void
}

interface SuggestInputProps {
  id: string
  label: ReactNode
  /** Hide the label when a heading right above already says it. */
  hideLabel?: boolean
  placeholder: string
  listLabel: string
  value: string
  suggestions: readonly Suggestion[]
  submit: { label: ReactNode; icon: ReactNode }
  onChange: (value: string) => void
  onSubmit: () => void
  onFocus?: () => void
}

/** A search field with suggestions, usable by touch, keyboard and screen
 * reader (the ARIA combobox pattern). */
export function SuggestInput(props: SuggestInputProps) {
  const { suggestions, value } = props
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const shown = open && value.trim() !== '' && suggestions.length > 0
  const current = shown ? suggestions[active] : undefined

  const choose = (suggestion: Suggestion) => {
    setOpen(false)
    setActive(-1)
    suggestion.select()
  }
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && shown) {
      // The first Escape closes the list; the browser would also erase the words.
      event.preventDefault()
      setOpen(false)
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    setOpen(true)
    const step = event.key === 'ArrowDown' ? 1 : -1
    // One stop past either end returns to the typed words.
    const stops = suggestions.length + 1
    const next = ((active + 1 + step + stops) % stops) - 1
    setActive(next)
    document.getElementById(`${listId}-${next}`)?.scrollIntoView?.({ block: 'nearest' })
  }

  return (
    <form
      aria-labelledby={`${props.id}-label`}
      className="relative"
      onSubmit={(event) => {
        event.preventDefault()
        if (current) {
          choose(current)
          return
        }
        setOpen(false)
        inputRef.current?.blur()
        props.onSubmit()
      }}
      role="search"
    >
      <label
        className={props.hideLabel ? 'sr-only' : 'mb-1.5 block text-lg font-bold'}
        htmlFor={props.id}
        id={`${props.id}-label`}
      >
        {props.label}
      </label>
      <div className="flex rounded-xl border-2 border-primary bg-card focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-ring">
        <input
          aria-activedescendant={current ? `${listId}-${active}` : undefined}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded={shown}
          autoComplete="off"
          className="h-14 min-w-0 flex-1 rounded-l-xl bg-transparent px-4 text-lg outline-hidden placeholder:text-muted-foreground"
          enterKeyHint="search"
          id={props.id}
          maxLength={160}
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            setOpen(true)
            setActive(-1)
            props.onChange(event.target.value)
          }}
          onFocus={(event) => {
            setOpen(true)
            // The keyboard hides half of a phone. Leave the rest to suggestions.
            if (window.matchMedia('(max-width: 40rem)').matches) {
              event.currentTarget.form?.scrollIntoView?.({ block: 'start' })
            }
            props.onFocus?.()
          }}
          onKeyDown={onKeyDown}
          placeholder={props.placeholder}
          ref={inputRef}
          role="combobox"
          type="search"
          value={value}
        />
        <button
          className="inline-flex min-w-14 items-center justify-center gap-2 rounded-r-[0.6rem] bg-primary px-4 text-lg font-bold text-primary-foreground hover:bg-primary/90"
          type="submit"
        >
          {props.submit.icon}
          <span className="max-sm:sr-only">{props.submit.label}</span>
        </button>
      </div>
      {/* tabIndex: the arrow keys move through it from the field. */}
      <div
        aria-label={props.listLabel}
        className={cn(
          'absolute inset-x-0 z-30 mt-2 max-h-[60vh] overflow-y-auto rounded-xl border border-border bg-popover p-1.5 shadow-lg',
          !shown && 'hidden',
        )}
        id={listId}
        role="listbox"
        tabIndex={-1}
      >
        {suggestions.map((suggestion, index) => (
          <div
            aria-selected={index === active}
            className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-accent aria-selected:bg-accent"
            id={`${listId}-${index}`}
            key={suggestion.key}
            onClick={() => choose(suggestion)}
            onKeyDown={undefined}
            // Keep the focus in the field until the tap has been handled.
            onMouseDown={(event) => event.preventDefault()}
            role="option"
            tabIndex={-1}
          >
            {suggestion.icon}
            <span className="min-w-0">
              <span className="block font-bold leading-snug">{suggestion.label}</span>
              {suggestion.detail ? (
                <span className="block text-muted-foreground">{suggestion.detail}</span>
              ) : null}
            </span>
          </div>
        ))}
      </div>
    </form>
  )
}
