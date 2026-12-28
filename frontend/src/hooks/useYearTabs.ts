import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { pickDefaultYear } from '../utils/meetings'
import { useToday } from './useToday'

/** Groups any date-bearing list into year tabs. Defaults to the current calendar year, or the most recent year
 * with data if not. Backed by a `?year=` URL search param rather
 * than local state, so a year is bookmarkable/shareable and survives a refresh; `replace: true` keeps year
 * switches (a filter, not a navigation) out of browser history. */
export function useYearTabs<T extends { date: string }>(items: T[]) {
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedYear = searchParams.get('year')
  const today = useToday()

  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date))
  const years = [...new Set(sorted.map((item) => item.date.slice(0, 4)))].sort((a, b) => b.localeCompare(a))
  const currentYear = String(today.getFullYear())
  const defaultYear = String(pickDefaultYear(years.map(Number), Number(currentYear)))
  const effectiveYear = selectedYear && years.includes(selectedYear) ? selectedYear : defaultYear
  const itemsForYear = sorted.filter((item) => item.date.slice(0, 4) === effectiveYear)

  const setSelectedYear = (year: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('year', year)
        return next
      },
      { replace: true },
    )
  }

  // Writes the inferred default year onto the URL once items have loaded, so a fresh/bookmarked page (no
  // `?year=`) reflects it instead of showing the right year with a stale URL.
  useEffect(() => {
    if (items.length > 0 && selectedYear == null) setSelectedYear(defaultYear)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, selectedYear])

  return { sorted, years, currentYear, effectiveYear, itemsForYear, setSelectedYear }
}
