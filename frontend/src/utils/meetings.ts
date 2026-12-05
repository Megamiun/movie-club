/** Orders a list of meetings for a picker so the most likely target is easy to find rather than scrolling a long
 * chronological list: the 4 closest to [referenceDate] (either direction) first, then everyone else chronologically.
 * Shared by the meeting detail page's swap/merge picker (referenceDate = that meeting's own date, excluding itself)
 * and the Watchlist's move-to-meeting picker (referenceDate = today, nothing to exclude). */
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

/** Groups meetings into calendar months (`YYYY-MM`, derived from each meeting's own date), preserving the input's
 * order within each month -- shared by `CalendarPage` and `PublicCalendarPage`, which otherwise had byte-identical
 * copies of this differing only in which meeting type they were generic over. */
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
