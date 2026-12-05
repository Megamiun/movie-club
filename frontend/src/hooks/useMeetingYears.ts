import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { meetingsApi } from '../api/meetings'
import { pickDefaultYear } from '../utils/meetings'
import { useAsync } from './useAsync'

/** Backs the Meetings/Calendar year-tab picker now that `GET .../meetings` is itself scoped to one year at a time
 * (see `MeetingRoutes`) -- a year-scoped listing can no longer tell the picker which *other* years exist, so this
 * fetches that list separately via `GET .../meetings/years` instead of deriving it from the (now single-year)
 * meetings response the way `useYearTabs` used to. Same `?year=` URL param / `replace: true` convention as
 * `useYearTabs`, just carrying a number instead of a string since there's no longer a date list to slice a year
 * out of. */
export function useMeetingYears(clubId: string) {
  const [searchParams, setSearchParams] = useSearchParams()
  const { data: years, loading, error, reload, silentReload } = useAsync(() => meetingsApi.listYears(clubId), [clubId])
  const selectedYear = searchParams.get('year')

  const availableYears = years ?? []
  const currentYear = new Date().getFullYear()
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

  // Once the real year list has loaded, write the inferred default onto the URL if nothing was there already --
  // without this, a fresh/bookmarked `/meetings` (no `?year=`) silently fetched `effectiveYear` correctly but
  // never reflected which year that was in the URL itself, until the reader happened to click a tab.
  useEffect(() => {
    if (years != null && selectedYear == null) setSelectedYear(defaultYear)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [years, selectedYear])

  return { years: availableYears, currentYear, effectiveYear, setSelectedYear, loading, error, reload, silentReload }
}
