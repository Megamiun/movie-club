import { api } from './client'
import type {
  PublicClub,
  PublicMeetingsBundle,
  PublicSeasonDetail,
  PublicSeriesBundle,
  PublicSeriesDetail,
  PublicWatchlistBundle,
} from './types'

/** Public, unauthenticated reads for a club that's opted into public visibility. A missing or non-public club
 * responds 404 either way (see `ClubService.requirePubliclyViewable`). */
export const publicApi = {
  getClub: (clubId: string) => api.get<PublicClub>(`/public/clubs/${clubId}`),
  getMeetings: (clubId: string) => api.get<PublicMeetingsBundle>(`/public/clubs/${clubId}/meetings`),
  getWatchlist: (clubId: string) => api.get<PublicWatchlistBundle>(`/public/clubs/${clubId}/watchlist`),
  getMeeting: (clubId: string, meetingId: string) =>
    api.get<PublicMeetingsBundle>(`/public/clubs/${clubId}/meetings/${meetingId}`),
  getSeries: (clubId: string) => api.get<PublicSeriesBundle>(`/public/clubs/${clubId}/series`),
  getSeriesDetail: (clubId: string, seriesId: string) =>
    api.get<PublicSeriesDetail>(`/public/clubs/${clubId}/series/${seriesId}`),
  getSeason: (clubId: string, seriesId: string, seasonId: string) =>
    api.get<PublicSeasonDetail>(`/public/clubs/${clubId}/series/${seriesId}/seasons/${seasonId}`),
}
