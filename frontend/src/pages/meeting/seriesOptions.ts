import type { MeetingWithPicks, Series, TmdbSuggestion, WatchlistEntry } from '../../api/types'
import { resolveTitle, type LanguagePreferences } from '../../utils/title'

/** The latest date each episode is scheduled for in the club. */
export function scheduledDates(meetings: MeetingWithPicks[]): Map<string, string> {
  const dates = new Map<string, string>()
  for (const { date, episodes } of meetings)
    for (const { episode } of episodes) if (date > (dates.get(episode.id) ?? '')) dates.set(episode.id, date)
  return dates
}

/** What to offer before anything is typed: series underway, the viewer's watchlist, everyone else's, then the rest. */
export function clubSeriesOptions(
  followed: Series[],
  underwayIds: string[],
  watchlist: WatchlistEntry[],
  viewerId: string | undefined,
  languagePrefs: LanguagePreferences,
): TmdbSuggestion[] {
  const followedOption = (group: string) => (series: Series) => ({
    ...series,
    title: resolveTitle(series, languagePrefs),
    group,
  })
  const watchlistOption = (group: string) => (entry: WatchlistEntry) => ({
    ...entry,
    originalTitle: entry.title,
    title: resolveTitle(
      {
        originalTitle: entry.title,
        originalLanguage: entry.originalLanguage,
        translations: entry.translations,
        customTitle: null,
        displayTitlePreference: 'ORIGINAL',
        displayLanguageCode: null,
      },
      languagePrefs,
    ),
    group,
  })
  const watchlistSeries = watchlist.filter((entry) => entry.type === 'SERIES').sort((a, b) => a.position - b.position)

  const candidates = [
    ...underwayIds
      .flatMap((id) => followed.filter((series) => series.globalSeriesId === id))
      .map(followedOption('Underway')),
    ...watchlistSeries.filter((entry) => entry.memberId === viewerId).map(watchlistOption('Your watchlist')),
    ...watchlistSeries.filter((entry) => entry.memberId !== viewerId).map(watchlistOption('Other watchlists')),
    ...followed.map(followedOption('Other club series')),
  ]

  const options = new Map<string, TmdbSuggestion>()
  for (const { tmdbId, title, originalTitle, year, posterUrl, group } of candidates)
    if (tmdbId && !options.has(tmdbId)) options.set(tmdbId, { tmdbId, title, originalTitle, year, posterUrl, group })
  return [...options.values()]
}
