import type { ChooserCount } from '../api/types'

export function mergeChooserCounts(lists: ChooserCount[][]): ChooserCount[] {
  const totals = new Map<string, number>()
  for (const list of lists) {
    for (const { memberId, count } of list) totals.set(memberId, (totals.get(memberId) ?? 0) + count)
  }
  return [...totals].map(([memberId, count]) => ({ memberId, count }))
}
