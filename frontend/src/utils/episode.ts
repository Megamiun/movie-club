import type { MeetingWithPicks } from '../api/types'

/** Falls back to bare "E#" while `seasonNumber` is still loading (see `useSeasonNumbers`) rather than blocking
 * the row on it. `seasonDigits`/`episodeDigits`, when known, zero-pad each half so codes line up (e.g. `S03E07`). */
export function episodeCode(
  seasonNumber: number | undefined,
  episodeNumber: number,
  seasonDigits?: number,
  episodeDigits?: number,
): string {
  const e = episodeDigits ? String(episodeNumber).padStart(episodeDigits, '0') : String(episodeNumber)
  if (seasonNumber === undefined) return `E${e}`
  const s = seasonDigits ? String(seasonNumber).padStart(seasonDigits, '0') : String(seasonNumber)
  return `S${s}E${e}`
}

export const seasonLabel = (number: number) => (number === 0 ? 'Specials' : `Season ${number}`)

/** The latest date each episode is scheduled for in the club. */
export function scheduledDates(meetings: MeetingWithPicks[]): Map<string, string> {
  const dates = new Map<string, string>()
  for (const { date, episodes } of meetings)
    for (const { episode } of episodes) if (date > (dates.get(episode.id) ?? '')) dates.set(episode.id, date)
  return dates
}
