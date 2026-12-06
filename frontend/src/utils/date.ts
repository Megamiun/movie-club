export type DateDisplayStyle = 'compact' | 'iso'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** 'compact' ("13 Sep 2026") or 'iso' (unchanged), per `DateDisplayContext`. Parses the string's digits directly
 * rather than `new Date(isoDate)` + `toLocaleDateString` -- a bare `YYYY-MM-DD` parses as UTC midnight, which
 * would render as the previous day in a negative-UTC-offset timezone. */
export function formatMeetingDate(isoDate: string, style: DateDisplayStyle): string {
  if (style === 'iso') return isoDate
  const [year, month, day] = isoDate.split('-')
  const monthName = MONTHS[Number(month) - 1] ?? month
  // Zero-padded so the day is always 2 characters -- with monospace rendering (see MeetingsPage's `DATE_TEXT_SX`),
  // this keeps every row's date column lined up like a table.
  return `${day.padStart(2, '0')} ${monthName} ${year}`
}

function startOfWeek(date: Date): number {
  const dayIndex = (date.getUTCDay() + 6) % 7 // Monday = 0 .. Sunday = 6
  const start = new Date(date)
  start.setUTCDate(date.getUTCDate() - dayIndex)
  return start.getTime()
}

/** True when [isoDate] falls in the same Mon-Sun week as today -- flags "this week's meeting" since there's no
 * server-side "current meeting" concept to key off. */
export function isCurrentWeek(isoDate: string): boolean {
  const [year, month, day] = isoDate.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  const today = new Date()
  const todayUtc = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()))
  return startOfWeek(date) === startOfWeek(todayUtc)
}
