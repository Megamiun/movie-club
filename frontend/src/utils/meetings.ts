/** Default year for a year-tab picker: the current calendar year if it has data, else the nearest future year
 * with data, else the most recent past year. Falls back to [currentYear] if [availableYears] is empty. */
export function pickDefaultYear(availableYears: number[], currentYear: number): number {
  if (availableYears.length === 0) return currentYear
  if (availableYears.includes(currentYear)) return currentYear
  const future = availableYears.filter((year) => year > currentYear).sort((a, b) => a - b)
  return future.length > 0 ? future[0] : Math.max(...availableYears)
}

/** Groups meetings into calendar months (`YYYY-MM`), preserving input order within each month. */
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
