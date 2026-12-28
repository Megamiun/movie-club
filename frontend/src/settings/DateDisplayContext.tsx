import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { DateDisplayStyle } from '../utils/date'
import { DateDisplayContext, type DateDisplayContextValue } from './useDateDisplay'

const STORAGE_KEY = 'movie-club-date-display-style'

function loadDateDisplayStyle(): DateDisplayStyle {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'iso' ? 'iso' : 'compact'
  } catch {
    return 'compact'
  }
}

/** 'compact' ("13 Sep 2026", default) or 'iso' ("2026-09-13"). Personal preference, `localStorage`-persisted
 * like `RatingDisplayContext`/`MemberPhotoContext` rather than club data. */
export function DateDisplayProvider({ children }: { children: ReactNode }) {
  const [dateStyle, setDateStyleState] = useState(loadDateDisplayStyle)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, dateStyle)
  }, [dateStyle])

  const value = useMemo<DateDisplayContextValue>(() => ({ dateStyle, setDateStyle: setDateStyleState }), [dateStyle])

  return <DateDisplayContext.Provider value={value}>{children}</DateDisplayContext.Provider>
}
