import clsx from 'clsx'
import { Cross } from 'lucide-react'
import React from 'react'

interface Props {
  className?: string
  /** Classes for the wordmark span; headers hide it on small widths. */
  textClassName?: string
}

export const Logo = ({ className, textClassName = '' }: Props) => {
  return (
    <span className={clsx('inline-flex items-center gap-2 whitespace-nowrap', className)}>
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"
      >
        <Cross className="size-5" />
      </span>
      <span className={clsx('font-semibold tracking-tight text-lg', textClassName)}>Lunas</span>
    </span>
  )
}
