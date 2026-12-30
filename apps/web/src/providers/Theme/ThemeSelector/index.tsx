'use client'

import React from 'react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useTheme } from '..'
import { themeIsValid } from '../types'

export const ThemeSelector: React.FC = () => {
  const { preference, setTheme } = useTheme()

  const onThemeChange = (value: string) => {
    if (value === 'auto') setTheme(null)
    else if (themeIsValid(value)) setTheme(value)
  }

  return (
    <div className="flex shrink-0 items-center gap-2" data-requires-js="">
      <label className="text-sm font-medium" htmlFor="footer-theme">
        Theme
      </label>
      <Select
        onValueChange={onThemeChange}
        value={preference === undefined ? '' : (preference ?? 'auto')}
      >
        <SelectTrigger
          className="w-24 gap-2 border-background/70 bg-transparent text-background transition-shadow data-[placeholder]:text-background focus-visible:ring-background focus-visible:ring-offset-foreground"
          id="footer-theme"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="auto">Auto</SelectItem>
          <SelectItem value="light">Light</SelectItem>
          <SelectItem value="dark">Dark</SelectItem>
        </SelectContent>
      </Select>
    </div>
  )
}
