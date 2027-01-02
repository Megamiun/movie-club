import type { Theme } from '@mui/material/styles'
import type { MeetingEpisodePick, MeetingWithPicks, Series } from '../../api/types'

export interface PickDragData {
  kind: 'movie' | 'episode'
  fromMeetingId: string
  label: string
}

/** Each row in a meeting's block is a drop target for that meeting. */
export interface MeetingDropData {
  meetingId: string
}

/** Tabular monospace so dates line up across rows. */
export const DATE_TEXT_SX = {
  fontFamily: 'ui-monospace, "SF Mono", "Cascadia Mono", "Segoe UI Mono", Consolas, "Liberation Mono", monospace',
  fontVariantNumeric: 'tabular-nums',
} as const

export interface MeetingTypeFilters {
  showMovies: boolean
  showEpisodes: boolean
}

/** Meeting boundary line. */
export const meetingSeparator = (theme: Theme) =>
  `1px solid ${theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.25)' : 'rgba(0, 0, 0, 0.2)'}`

/** Whole-row tint for the current calendar week. */
export function currentWeekBg(isThisWeek: boolean, isHovered: boolean) {
  if (isHovered) return 'action.selected'
  return isThisWeek ? 'action.focus' : undefined
}

/** True when [onlyIfCurrent] is absent or the review still matches it. */
function matchesCurrent<
  R extends { memberId: string; qualityOptionId: string | null; sentimentOptionId: string | null },
>(
  reviews: R[],
  memberId: string,
  onlyIfCurrent: { quality?: string | null; sentiment?: string | null } | undefined,
): boolean {
  if (!onlyIfCurrent) return true
  const current = reviews.find((r) => r.memberId === memberId)
  if ('quality' in onlyIfCurrent && (current?.qualityOptionId ?? null) !== onlyIfCurrent.quality) return false
  if ('sentiment' in onlyIfCurrent && (current?.sentimentOptionId ?? null) !== onlyIfCurrent.sentiment) return false
  return true
}

/** Replaces or appends [memberId]'s review. `undefined` leaves a field alone, `null` clears it. */
function upsertReview<R extends { memberId: string; qualityOptionId: string | null; sentimentOptionId: string | null }>(
  reviews: R[],
  memberId: string,
  quality: string | null | undefined,
  sentiment: string | null | undefined,
  createIfMissing: () => R,
): R[] {
  if (!reviews.some((r) => r.memberId === memberId)) {
    return [
      ...reviews,
      { ...createIfMissing(), qualityOptionId: quality ?? null, sentimentOptionId: sentiment ?? null },
    ]
  }
  return reviews.map((r) => {
    if (r.memberId !== memberId) return r
    return {
      ...r,
      qualityOptionId: quality === undefined ? r.qualityOptionId : quality,
      sentimentOptionId: sentiment === undefined ? r.sentimentOptionId : sentiment,
    }
  })
}

/** Shared shell for patching a movie's or an episode's review. */
export function patchPickReview<
  P,
  R extends { memberId: string; qualityOptionId: string | null; sentimentOptionId: string | null },
>(
  prev: MeetingWithPicks[] | null,
  meetingId: string,
  memberId: string,
  quality: string | null | undefined,
  sentiment: string | null | undefined,
  onlyIfCurrent: { quality?: string | null; sentiment?: string | null } | undefined,
  accessors: {
    getPicks: (meeting: MeetingWithPicks) => P[]
    withPicks: (meeting: MeetingWithPicks, picks: P[]) => MeetingWithPicks
    matchPick: (pick: P) => boolean
    getReviews: (pick: P) => R[]
    withReviews: (pick: P, reviews: R[]) => P
    createIfMissing: () => R
  },
): MeetingWithPicks[] | null {
  if (!prev) return prev
  const meetingIndex = prev.findIndex((m) => m.id === meetingId)
  if (meetingIndex === -1) return prev
  const meeting = prev[meetingIndex]
  const picks = accessors.getPicks(meeting)
  const pickIndex = picks.findIndex(accessors.matchPick)
  if (pickIndex === -1 || !matchesCurrent(accessors.getReviews(picks[pickIndex]), memberId, onlyIfCurrent)) return prev

  const nextPicks = [...picks]
  const nextReviews = upsertReview(
    accessors.getReviews(nextPicks[pickIndex]),
    memberId,
    quality,
    sentiment,
    accessors.createIfMissing,
  )
  nextPicks[pickIndex] = accessors.withReviews(nextPicks[pickIndex], nextReviews)
  const next = [...prev]
  next[meetingIndex] = accessors.withPicks(meeting, nextPicks)
  return next
}

export type EpisodeReviewPatch = [
  meetingId: string,
  episodeId: string,
  memberId: string,
  quality: string | null | undefined,
  sentiment: string | null | undefined,
  onlyIfCurrent?: { quality?: string | null; sentiment?: string | null },
]

export function patchEpisodeReview(
  prev: MeetingWithPicks[] | null,
  ...[meetingId, episodeId, memberId, quality, sentiment, onlyIfCurrent]: EpisodeReviewPatch
): MeetingWithPicks[] | null {
  return patchPickReview(prev, meetingId, memberId, quality, sentiment, onlyIfCurrent, {
    getPicks: (m) => m.episodes,
    withPicks: (m, episodes) => ({ ...m, episodes }),
    matchPick: (p) => p.episode.id === episodeId,
    getReviews: (p) => p.reviews,
    withReviews: (p, reviews) => ({ ...p, reviews }),
    createIfMissing: () => ({
      episodeId,
      memberId,
      qualityOptionId: null,
      sentimentOptionId: null,
      comment: null,
    }),
  })
}

export function groupEpisodesBySeries(episodes: MeetingEpisodePick[]) {
  const order: (string | null)[] = []
  const bySeriesId = new Map<string | null, { series: Series | null; picks: MeetingEpisodePick[] }>()
  for (const pick of episodes) {
    const key = pick.series?.id ?? null
    if (!bySeriesId.has(key)) {
      bySeriesId.set(key, { series: pick.series, picks: [] })
      order.push(key)
    }
    bySeriesId.get(key)!.picks.push(pick)
  }
  return order.map((key) => bySeriesId.get(key)!)
}
