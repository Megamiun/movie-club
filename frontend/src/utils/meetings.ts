/** Default year for a year-tab picker: the current calendar year if it has data, else the nearest future year
 * with data, else the most recent past year. Falls back to [currentYear] if [availableYears] is empty. */
export function pickDefaultYear(availableYears: number[], currentYear: number): number {
  if (availableYears.length === 0) return currentYear
  if (availableYears.includes(currentYear)) return currentYear
  const future = availableYears.filter((year) => year > currentYear).sort((a, b) => a - b)
  return future.length > 0 ? future[0] : Math.max(...availableYears)
}

/** Orders meetings for a picker: the 4 closest to [referenceDate] (either direction) first, then the rest
 * chronologically. Shared by the meeting detail page's swap/merge picker and the Watchlist's move-to-meeting
 * picker. */
export function orderMeetingsByProximity<T extends { id: string; date: string }>(
  meetings: T[],
  referenceDate: string,
  excludeId?: string,
): T[] {
  const others = excludeId ? meetings.filter((m) => m.id !== excludeId) : meetings
  const referenceTime = new Date(referenceDate).getTime()
  const byDistance = [...others].sort(
    (a, b) => Math.abs(new Date(a.date).getTime() - referenceTime) - Math.abs(new Date(b.date).getTime() - referenceTime),
  )
  const closest = byDistance.slice(0, 4)
  const closestIds = new Set(closest.map((m) => m.id))
  const rest = others.filter((m) => !closestIds.has(m.id)).sort((a, b) => a.date.localeCompare(b.date))
  return [...closest, ...rest]
}

/** Groups meetings into calendar months (`YYYY-MM`), preserving input order within each month. Shared by
 * `CalendarPage` and `PublicCalendarPage`. */
export function groupMeetingsByMonth<T extends { date: string }>(meetings: T[]): { month: string; meetings: T[] }[] {
  const order: string[] = []
  const byMonth = new Map<string, T[]>()
  for (const meeting of meetings) {
    const month = meeting.date.slice(0, 7)
    if (!byMonth.has(month)) {
      byMonth.set(month, [])
      order.push(month)
    }
    byMonth.get(month)!.push(meeting)
  }
  return order.map((month) => ({ month, meetings: byMonth.get(month)! }))
}
