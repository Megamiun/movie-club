import { api } from './client'
import type { Movie, MovieReview, TmdbSearchResult, Translation } from './types'

export const moviesApi = {
  list: (meetingId: string) => api.get<Movie[]>(`/meetings/${meetingId}/movies`),

  search: (query: string) => api.get<TmdbSearchResult[]>(`/movies/search?q=${encodeURIComponent(query)}`),

  getTranslations: (movieId: string) => api.get<Translation[]>(`/movies/${movieId}/translations`),

  addByTmdbId: (meetingId: string, tmdbId: string, chosenByMemberId: string, watchLink?: string) =>
    api.post<Movie>(`/meetings/${meetingId}/movies`, { tmdbId, chosenByMemberId, watchLink }),

  update: (
    movieId: string,
    body: { customTitle?: string; preference?: string; languageCode?: string; watchLink?: string; meetingId?: string },
  ) => api.patch<Movie>(`/movies/${movieId}`, body),

  remove: (movieId: string) => api.delete<void>(`/movies/${movieId}`),

  rate: (movieId: string, qualityOptionId?: string, sentimentOptionId?: string, comment?: string) =>
    api.put<MovieReview>(`/movies/${movieId}/review`, { qualityOptionId, sentimentOptionId, comment }),

  // targetMemberId (defaults to the viewer's own) lets any club member correct any other member's quality/
  // sentiment pick -- see MovieService.rateQuality's own doc comment.
  rateQuality: (movieId: string, optionId: string | null, targetMemberId?: string) =>
    api.patch<MovieReview>(`/movies/${movieId}/review/quality`, { optionId, memberId: targetMemberId }),

  rateSentiment: (movieId: string, optionId: string | null, targetMemberId?: string) =>
    api.patch<MovieReview>(`/movies/${movieId}/review/sentiment`, { optionId, memberId: targetMemberId }),

  listReviews: (movieId: string) => api.get<MovieReview[]>(`/movies/${movieId}/reviews`),
}
