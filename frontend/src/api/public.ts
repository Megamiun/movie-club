import { api } from './client'
import type { PublicClub, PublicMeetingsBundle, PublicWatchlistBundle } from './types'

/** Public, unauthenticated reads of a club that's opted into public visibility -- reuses the same `api` client
 * every other module does (it already sends no `Authorization` header when logged out, and these backend routes
 * never read that header regardless). A club that's missing or not public responds 404 either way (see
 * `ClubService.requirePubliclyViewable`), so these calls fail the same way for both cases. */
export const publicApi = {
  getClub: (clubId: string) => api.get<PublicClub>(`/public/clubs/${clubId}`),
  getMeetings: (clubId: string) => api.get<PublicMeetingsBundle>(`/public/clubs/${clubId}/meetings`),
  getWatchlist: (clubId: string) => api.get<PublicWatchlistBundle>(`/public/clubs/${clubId}/watchlist`),
}
