import type { Episode, MeetingWithPicks, SeasonEpisodes } from '../../api/types'
import { episodeCode } from '../../utils/episode'

export interface PlanEpisode {
  episode: Episode
  seasonNumber: number
  code: string
  title: string
}

export interface PlannedMeeting {
  /** Null when the club has no meeting left for these episodes. */
  meeting: MeetingWithPicks | null
  episodes: PlanEpisode[]
}

/** Every episode in watching order, with specials last. */
export function inWatchingOrder(seasons: SeasonEpisodes[]): PlanEpisode[] {
  const seasonDigits = Math.max(1, ...seasons.map(({ season }) => String(season.number).length))
  const specialsLast = (number: number) => (number === 0 ? Infinity : number)
  return seasons
    .toSorted((a, b) => (specialsLast(a.season.number) < specialsLast(b.season.number) ? -1 : 1))
    .flatMap(({ season, episodes }) => {
      const episodeDigits = Math.max(1, ...episodes.map((episode) => String(episode.number).length))
      return episodes.map((episode) => ({
        episode,
        seasonNumber: season.number,
        code: episodeCode(season.number, episode.number, seasonDigits, episodeDigits),
        title: episode.title ?? `Episode ${episode.number}`,
      }))
    })
}

/** Groups in order, `perMeeting` at a time. */
export function splitEvenly(episodes: PlanEpisode[], perMeeting: number): PlanEpisode[][] {
  const groups: PlanEpisode[][] = []
  for (let start = 0; start < episodes.length; start += perMeeting)
    groups.push(episodes.slice(start, start + perMeeting))
  return groups
}

/** The groups as arranged by hand. An episode that isn't in them joins the one before it. */
export function arrange(episodes: PlanEpisode[], arrangement: string[][]): PlanEpisode[][] {
  const groups: PlanEpisode[][] = arrangement.map(() => [])
  let previousIndex = 0
  for (const item of episodes) {
    const index = arrangement.findIndex((ids) => ids.includes(item.episode.id))
    previousIndex = index === -1 ? previousIndex : index
    groups[previousIndex].push(item)
  }
  return groups
}

/** The plan's arrangement with one episode moved. Everything else stays, so a meeting can end up empty. */
export function moveEpisode(plan: PlannedMeeting[], episodeId: string, toIndex: number): string[][] {
  const groups = plan.map(({ episodes }) => episodes.map(({ episode }) => episode.id).filter((id) => id !== episodeId))
  if (toIndex === groups.length) groups.push([])
  groups[toIndex].push(episodeId)
  return groups
}

/**
 * Gives each group the first meeting after the previous one's. `meetings` is sorted by date. `pickedDates` moves a group, by
 * its index, and the later ones follow. A picked date that no longer comes after the previous group is ignored.
 */
export function planMeetings(
  groups: PlanEpisode[][],
  meetings: MeetingWithPicks[],
  startDate: string,
  pickedDates: Record<number, string>,
): PlannedMeeting[] {
  let previousDate = ''
  return groups.map((episodes, index) => {
    const available = meetings.filter((meeting) => meeting.date > previousDate)
    const meeting =
      available.find((option) => option.date === pickedDates[index]) ??
      available.find((option) => index > 0 || option.date >= startDate) ??
      null
    previousDate = meeting?.date ?? '9999'
    return { meeting, episodes }
  })
}
