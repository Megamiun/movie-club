import { useSearchParams } from 'react-router-dom'

export type DashboardPeriodMode = 'all' | 'month' | 'year' | 'month-range' | 'year-range'

const PARAM_KEYS = ['month', 'year', 'fromMonth', 'fromMonthYear', 'toMonth', 'toMonthYear', 'fromYear', 'toYear'] as const
type ParamKey = (typeof PARAM_KEYS)[number]

const pad = (n: number) => String(n).padStart(2, '0')
const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate()
const monthStart = (year: number, month: number) => `${year}-${pad(month)}-01`
const monthEnd = (year: number, month: number) => `${year}-${pad(month)}-${pad(daysInMonth(year, month))}`
const monthLabel = (year: number, month: number) =>
  new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

/** Generalizes `useYearTabs`'s URL-param-backed, default-to-current approach to the dashboard's richer period shape
 * (a bare month/year, or a grouped range of either) -- unlike that hook, this one resolves all the way down to a
 * plain `{from, to}` inclusive date range, since that's all `GET /clubs/{clubId}/dashboard` needs; every filter-
 * shape decision (specific month vs. grouped years, etc.) collapses before it ever reaches the API call. `replace:
 * true` on every change, same as `useYearTabs`, so filtering never pollutes browser history. */
export function useDashboardPeriod() {
  const [searchParams, setSearchParams] = useSearchParams()
  const now = new Date()
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth() + 1

  const mode = (searchParams.get('mode') as DashboardPeriodMode | null) ?? 'all'
  const numbers = Object.fromEntries(PARAM_KEYS.map((key) => [key, Number(searchParams.get(key))])) as Record<ParamKey, number>

  const month = numbers.month || currentMonth
  const year = numbers.year || currentYear
  const fromMonth = numbers.fromMonth || 1
  const fromMonthYear = numbers.fromMonthYear || currentYear
  const toMonth = numbers.toMonth || currentMonth
  const toMonthYear = numbers.toMonthYear || currentYear
  const fromYear = numbers.fromYear || currentYear - 1
  const toYear = numbers.toYear || currentYear

  let from: string | null = null
  let to: string | null = null
  let label = 'All time'

  if (mode === 'month') {
    from = monthStart(year, month)
    to = monthEnd(year, month)
    label = monthLabel(year, month)
  } else if (mode === 'year') {
    from = `${year}-01-01`
    to = `${year}-12-31`
    label = String(year)
  } else if (mode === 'month-range') {
    from = monthStart(fromMonthYear, fromMonth)
    to = monthEnd(toMonthYear, toMonth)
    label = `${monthLabel(fromMonthYear, fromMonth)} – ${monthLabel(toMonthYear, toMonth)}`
  } else if (mode === 'year-range') {
    from = `${fromYear}-01-01`
    to = `${toYear}-12-31`
    label = `${fromYear} – ${toYear}`
  }

  const setMode = (nextMode: DashboardPeriodMode) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('mode', nextMode)
        return next
      },
      { replace: true },
    )
  }

  const setValue = (key: ParamKey, value: number) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set(key, String(value))
        return next
      },
      { replace: true },
    )
  }

  return {
    mode,
    from,
    to,
    label,
    month,
    year,
    fromMonth,
    fromMonthYear,
    toMonth,
    toMonthYear,
    fromYear,
    toYear,
    setMode,
    setValue,
  }
}

export type DashboardPeriod = ReturnType<typeof useDashboardPeriod>
