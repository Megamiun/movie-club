import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { meetingsApi } from '../api/meetings'
import { pickDefaultYear } from '../utils/meetings'
import { useAsync } from './useAsync'
import { useToday } from './useToday'

/** Fetches available years via `GET .../meetings/years`, since the meetings response is now scoped to one year
 * and can't derive the list itself (see `MeetingRoutes`). Same `?year=` URL convention as `useYearTabs`. */
export function useMeetingYears(clubId: string) {
  const [searchParams, setSearchParams] = useSearchParams()
  const { data: years, loading, error, reload, silentReload } = useAsync(() => meetingsApi.listYears(clubId), [clubId])
  const selectedYear = searchParams.get('year')

  const availableYears = years ?? []
  const currentYear = useToday().getFullYear()
  const defaultYear = pickDefaultYear(availableYears, currentYear)
  const selectedAsNumber = selectedYear ? Number(selectedYear) : null
  const effectiveYear = selectedAsNumber && availableYears.includes(selectedAsNumber) ? selectedAsNumber : defaultYear

  const setSelectedYear = (year: number) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('year', String(year))
        return next
      },
      { replace: true },
    )
  }

  // Write the inferred default year onto the URL once loaded, so a bookmarked `/meetings` with no `?year=`
  // reflects the year it's actually showing.
  useEffect(() => {
    if (years != null && selectedYear == null) setSelectedYear(defaultYear)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [years, selectedYear])

  return { years: availableYears, currentYear, effectiveYear, setSelectedYear, loading, error, reload, silentReload }
}
