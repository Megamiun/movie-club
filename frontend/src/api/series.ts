import { api } from './client'
import type {
  Episode,
  EpisodeReview,
  EpisodeSearchResult,
  Season,
  SeasonReview,
  Series,
  SeriesReview,
  TmdbSearchResult,
  Translation,
} from './types'

export const seriesApi = {
  list: (clubId: string) => api.get<Series[]>(`/clubs/${clubId}/series`),

  search: (query: string) => api.get<TmdbSearchResult[]>(`/series/search?q=${encodeURIComponent(query)}`),

  add: (clubId: string, imdbUrlOrId: string) => api.post<Series>(`/clubs/${clubId}/series`, { imdbUrlOrId }),

  addByTmdbId: (clubId: string, tmdbId: string) => api.post<Series>(`/clubs/${clubId}/series`, { tmdbId }),

  get: (seriesId: string) => api.get<Series>(`/series/${seriesId}`),

  getTranslations: (seriesId: string) => api.get<Translation[]>(`/series/${seriesId}/translations`),

  updateDisplayTitle: (seriesId: string, preference: string, customTitle?: string, languageCode?: string) =>
    api.patch<Series>(`/series/${seriesId}`, { customTitle, preference, languageCode }),

  rate: (seriesId: string, qualityOptionId?: string, sentimentOptionId?: string, comment?: string) =>
    api.put<SeriesReview>(`/series/${seriesId}/review`, { qualityOptionId, sentimentOptionId, comment }),

  // targetMemberId (defaults to the viewer's own) lets any club member correct any other member's quality/
  // sentiment pick -- see SeriesService.rateQuality's own doc comment.
  rateQuality: (seriesId: string, optionId: string | null, targetMemberId?: string) =>
    api.patch<SeriesReview>(`/series/${seriesId}/review/quality`, { optionId, memberId: targetMemberId }),

  rateSentiment: (seriesId: string, optionId: string | null, targetMemberId?: string) =>
    api.patch<SeriesReview>(`/series/${seriesId}/review/sentiment`, { optionId, memberId: targetMemberId }),

  // Always 200 with a review-shaped object (all fields null when the viewer hasn't rated yet), never a 404 --
  // see SeriesService.findReview's own doc comment.
  getMyReview: (seriesId: string) => api.get<SeriesReview>(`/series/${seriesId}/review`),

  listReviews: (seriesId: string) => api.get<SeriesReview[]>(`/series/${seriesId}/reviews`),

  listSeasons: (seriesId: string) => api.get<Season[]>(`/series/${seriesId}/seasons`),

  addSeason: (seriesId: string, number: number, title?: string) =>
    api.post<Season>(`/series/${seriesId}/seasons`, { number, title }),

  importSeasons: (seriesId: string) => api.post<{ created: number }>(`/series/${seriesId}/import-seasons`),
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

  getMyReview: (seasonId: string) => api.get<SeasonReview>(`/seasons/${seasonId}/review`),

  listReviews: (seasonId: string) => api.get<SeasonReview[]>(`/seasons/${seasonId}/reviews`),

  listEpisodes: (seasonId: string) => api.get<Episode[]>(`/seasons/${seasonId}/episodes`),

  addEpisode: (seasonId: string, number: number, title?: string, meetingId?: string) =>
    api.post<Episode>(`/seasons/${seasonId}/episodes`, { number, title, meetingId }),
}

export const episodesApi = {
  search: (clubId: string, query: string) =>
    api.get<EpisodeSearchResult[]>(`/clubs/${clubId}/episodes/search?q=${encodeURIComponent(query)}`),

  nextSuggestions: (clubId: string) =>
    api.get<EpisodeSearchResult[]>(`/clubs/${clubId}/episodes/next-suggestions`),

  // Kept as its own endpoint (not the consolidated `mediaItemsApi.refreshMetadata`) since a never-refreshed
  // episode has no `mediaItemId` yet -- see `MediaItemService`'s own doc for why.
  refreshMetadata: (episodeId: string) => api.post<Episode>(`/episodes/${episodeId}/refresh-metadata`),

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

  getMyReview: (episodeId: string) => api.get<EpisodeReview>(`/episodes/${episodeId}/review`),

  listForMeeting: (meetingId: string) => api.get<Episode[]>(`/meetings/${meetingId}/episodes`),
}
