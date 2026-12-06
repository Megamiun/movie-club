import { api } from './client'
import type { PublicClub, PublicMeetingsBundle, PublicWatchlistBundle } from './types'

/** Public, unauthenticated reads for a club that's opted into public visibility. A missing or non-public club
 * responds 404 either way (see `ClubService.requirePubliclyViewable`). */
export const publicApi = {
  getClub: (clubId: string) => api.get<PublicClub>(`/public/clubs/${clubId}`),
  getMeetings: (clubId: string) => api.get<PublicMeetingsBundle>(`/public/clubs/${clubId}/meetings`),
  getWatchlist: (clubId: string) => api.get<PublicWatchlistBundle>(`/public/clubs/${clubId}/watchlist`),
}
