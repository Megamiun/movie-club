import { api } from './client'
import type { RankedMovie } from './types'

export const rankingApi = {
  listMovies: async (clubId: string, memberId: string) => {
    const movies = await api.get<RankedMovie[]>(`/clubs/${clubId}/members/${memberId}/ranking/movies`)
    return movies.map((movie) => ({ ...movie, position: movie.position ?? null }))
  },

  moveMovie: (clubId: string, movieId: string, position: number) =>
    api.patch<void>(`/clubs/${clubId}/ranking/movies/${movieId}`, { position }),
}
