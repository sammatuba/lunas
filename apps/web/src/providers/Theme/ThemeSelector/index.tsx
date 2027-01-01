'use client'

import React from 'react'
import { T } from '@/components/T'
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
      <label htmlFor="footer-theme">
        <T en="Theme" fil="Kulay" />
      </label>
      <Select
        onValueChange={onThemeChange}
        value={preference === undefined ? '' : (preference ?? 'auto')}
      >
        <SelectTrigger
          className="h-11 w-32 gap-2 border-current/60 bg-transparent text-inherit transition-shadow data-[placeholder]:text-inherit focus-visible:ring-current"
          id="footer-theme"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="auto">Auto</SelectItem>
          <SelectItem value="light">
            <T en="Light" fil="Maliwanag" />
          </SelectItem>
          <SelectItem value="dark">
            <T en="Dark" fil="Madilim" />
          </SelectItem>
        </SelectContent>
      </Select>
    </div>
  )
}
