import { api } from './client'
import type {
  Episode,
  EpisodeReview,
  EpisodeSearchResult,
  Season,
  SeasonReview,
  Series,
  SeriesCatalog,
  SeriesEpisodes,
  SeriesReview,
  TmdbSearchResult,
  Translation,
} from './types'

export const seriesApi = {
  list: (clubId: string) => api.get<Series[]>(`/clubs/${clubId}/series`),

  listUnderway: (clubId: string) => api.get<string[]>(`/clubs/${clubId}/series/underway`),

  search: (query: string) => api.get<TmdbSearchResult[]>(`/series/search?q=${encodeURIComponent(query)}`),

  addByTmdbId: (clubId: string, tmdbId: string) => api.post<Series>(`/clubs/${clubId}/series`, { tmdbId }),

  loadEpisodes: (tmdbId: string, refresh = false) =>
    api.post<SeriesEpisodes>('/series/load-episodes', { tmdbId, refresh }),

  get: (globalSeriesId: string) => api.get<SeriesCatalog>(`/series/${globalSeriesId}`),

  getTranslations: (globalSeriesId: string) => api.get<Translation[]>(`/series/${globalSeriesId}/translations`),

  updateDisplayTitle: (
    clubId: string,
    clubSeriesId: string,
    preference: string,
    customTitle?: string,
    languageCode?: string,
  ) => api.patch<Series>(`/clubs/${clubId}/series/${clubSeriesId}`, { customTitle, preference, languageCode }),

  rate: (globalSeriesId: string, qualityOptionId?: string, sentimentOptionId?: string, comment?: string) =>
    api.put<SeriesReview>(`/series/${globalSeriesId}/review`, { qualityOptionId, sentimentOptionId, comment }),

  // targetMemberId (defaults to the viewer's own) lets any club member correct any other member's quality/
  // sentiment pick -- see SeriesService.rateQuality's own doc comment.
  rateQuality: (globalSeriesId: string, optionId: string | null, targetMemberId?: string) =>
    api.patch<SeriesReview>(`/series/${globalSeriesId}/review/quality`, { optionId, memberId: targetMemberId }),

  rateSentiment: (globalSeriesId: string, optionId: string | null, targetMemberId?: string) =>
    api.patch<SeriesReview>(`/series/${globalSeriesId}/review/sentiment`, { optionId, memberId: targetMemberId }),

  getMyReview: (globalSeriesId: string, clubId: string) =>
    api.get<SeriesReview>(`/series/${globalSeriesId}/review?clubId=${clubId}`),

  listReviews: (globalSeriesId: string, clubId: string) =>
    api.get<SeriesReview[]>(`/series/${globalSeriesId}/reviews?clubId=${clubId}`),

  listSeasons: (globalSeriesId: string) => api.get<Season[]>(`/series/${globalSeriesId}/seasons`),

  addSeason: (globalSeriesId: string, number: number, title?: string) =>
    api.post<Season>(`/series/${globalSeriesId}/seasons`, { number, title }),

  importSeasons: (clubId: string, clubSeriesId: string) =>
    api.post<{ created: number }>(`/clubs/${clubId}/series/${clubSeriesId}/import-seasons`),
}

export const seasonsApi = {
  get: (seasonId: string) => api.get<Season>(`/seasons/${seasonId}`),

  listSiblings: (seasonId: string) => api.get<Season[]>(`/seasons/${seasonId}/siblings`),

  rate: (seasonId: string, qualityOptionId?: string, sentimentOptionId?: string, comment?: string) =>
    api.put<SeasonReview>(`/seasons/${seasonId}/review`, { qualityOptionId, sentimentOptionId, comment }),

  rateQuality: (seasonId: string, optionId: string | null, targetMemberId?: string) =>
    api.patch<SeasonReview>(`/seasons/${seasonId}/review/quality`, { optionId, memberId: targetMemberId }),

  rateSentiment: (seasonId: string, optionId: string | null, targetMemberId?: string) =>
    api.patch<SeasonReview>(`/seasons/${seasonId}/review/sentiment`, { optionId, memberId: targetMemberId }),

  getMyReview: (seasonId: string, clubId: string) =>
    api.get<SeasonReview>(`/seasons/${seasonId}/review?clubId=${clubId}`),

  listReviews: (seasonId: string, clubId: string) =>
    api.get<SeasonReview[]>(`/seasons/${seasonId}/reviews?clubId=${clubId}`),

  listEpisodes: (seasonId: string) => api.get<Episode[]>(`/seasons/${seasonId}/episodes`),

  addEpisode: (seasonId: string, number: number, title?: string, meetingId?: string) =>
    api.post<Episode>(`/seasons/${seasonId}/episodes`, { number, title, meetingId }),
}

export const episodesApi = {
  nextSuggestions: (clubId: string) => api.get<EpisodeSearchResult[]>(`/clubs/${clubId}/episodes/next-suggestions`),

  // Kept as its own endpoint (not the consolidated `mediaItemsApi.refreshMetadata`) since a never-refreshed
  // episode has no `mediaItemId` yet -- see `MediaItemService`'s own doc for why.
  refreshMetadata: (episodeId: string) => api.post<Episode>(`/episodes/${episodeId}/refresh-metadata`),

  addToMeeting: (meetingId: string, episodeIds: string[], chosenByMemberId?: string) =>
    api.post<Episode[]>(`/meetings/${meetingId}/episodes`, { episodeIds, chosenByMemberId }),

  assignToMeeting: (episodeId: string, meetingId: string) =>
    api.post<Episode>(`/episodes/${episodeId}/meetings/${meetingId}`),

  unassignFromMeeting: (episodeId: string, meetingId: string) =>
    api.delete<Episode>(`/episodes/${episodeId}/meetings/${meetingId}`),

  rate: (episodeId: string, qualityOptionId?: string, sentimentOptionId?: string, comment?: string) =>
    api.put<EpisodeReview>(`/episodes/${episodeId}/review`, { qualityOptionId, sentimentOptionId, comment }),

  rateQuality: (episodeId: string, optionId: string | null, targetMemberId?: string) =>
    api.patch<EpisodeReview>(`/episodes/${episodeId}/review/quality`, { optionId, memberId: targetMemberId }),

  rateSentiment: (episodeId: string, optionId: string | null, targetMemberId?: string) =>
    api.patch<EpisodeReview>(`/episodes/${episodeId}/review/sentiment`, { optionId, memberId: targetMemberId }),

  getMyReview: (episodeId: string, clubId: string) =>
    api.get<EpisodeReview>(`/episodes/${episodeId}/review?clubId=${clubId}`),
}
