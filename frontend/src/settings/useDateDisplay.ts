import { createContext, useContext } from 'react'
import type { DateDisplayStyle } from '../utils/date'

export interface DateDisplayContextValue {
  dateStyle: DateDisplayStyle
  setDateStyle: (value: DateDisplayStyle) => void
}

export const DateDisplayContext = createContext<DateDisplayContextValue | null>(null)

export function useDateDisplay() {
  const ctx = useContext(DateDisplayContext)
  if (!ctx) throw new Error('useDateDisplay must be used within DateDisplayProvider')
  return ctx
}
