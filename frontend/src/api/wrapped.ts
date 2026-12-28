import { api } from './client'
import type { WrappedStats } from './types'

export const wrappedApi = {
  listYears: (clubId: string) => api.get<number[]>(`/clubs/${clubId}/wrapped`),

  get: async (clubId: string, year: number, memberId?: string | null): Promise<WrappedStats> => {
    const stats = await api.get<WrappedStats>(
      `/clubs/${clubId}/wrapped/${year}${memberId ? `?memberId=${memberId}` : ''}`,
    )
    return {
      ...stats,
      movies: stats.movies.map((movie) => ({
        ...movie,
        originalLanguage: movie.originalLanguage ?? null,
        customTitle: movie.customTitle ?? null,
        displayLanguageCode: movie.displayLanguageCode ?? null,
      })),
    }
  },
}
