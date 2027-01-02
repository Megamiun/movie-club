import type { Bucket, ChooserCount } from '../api/types'

export function mergeChooserCounts(lists: ChooserCount[][]): ChooserCount[] {
  const totals = new Map<string, number>()
  for (const list of lists) {
    for (const { memberId, count } of list) totals.set(memberId, (totals.get(memberId) ?? 0) + count)
  }
  return [...totals].map(([memberId, count]) => ({ memberId, count }))
}

/** The member's own count when `memberId` is set, else the total. */
export function countFor(bucket: Pick<Bucket, 'count' | 'chooserCounts'>, memberId?: string): number {
  if (memberId === undefined) return bucket.count
  return bucket.chooserCounts.find((c) => c.memberId === memberId)?.count ?? 0
}

/** Largest first by the member's own count when `memberId` is set, else by the total; the total breaks ties. */
export function rankBuckets(buckets: Bucket[], memberId?: string): Bucket[] {
  return [...buckets].sort((a, b) => countFor(b, memberId) - countFor(a, memberId) || b.count - a.count)
}
