import type { Bucket, ChooserCount } from '../api/types'

export function mergeChooserCounts(lists: ChooserCount[][]): ChooserCount[] {
  const totals = new Map<string, number>()
  for (const list of lists) {
    for (const { memberId, count } of list) totals.set(memberId, (totals.get(memberId) ?? 0) + count)
  }
  return [...totals].map(([memberId, count]) => ({ memberId, count }))
}

/** Largest first by the member's own count when `memberId` is set, else by the total; the total breaks ties. */
export function rankBuckets(buckets: Bucket[], memberId?: string): Bucket[] {
  const scoreOf = (bucket: Bucket) =>
    memberId === undefined ? bucket.count : (bucket.chooserCounts.find((c) => c.memberId === memberId)?.count ?? 0)
  return [...buckets].sort((a, b) => scoreOf(b) - scoreOf(a) || b.count - a.count)
}
