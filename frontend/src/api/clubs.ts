import { api } from './client'
import type { Club, ClubDetail, ClubMember, RatingOption, RatingScale } from './types'

export const clubsApi = {
  list: () => api.get<Club[]>('/clubs'),

  create: (name: string) => api.post<ClubDetail>('/clubs', { name }),

  get: (clubId: string) => api.get<ClubDetail>(`/clubs/${clubId}`),

  addMember: (clubId: string, memberId: string, role: string) =>
    api.post<ClubMember>(`/clubs/${clubId}/members`, { memberId, role }),

  changeRole: (clubId: string, memberId: string, role: string) =>
    api.patch<ClubMember>(`/clubs/${clubId}/members/${memberId}`, { role }),

  removeMember: (clubId: string, memberId: string) => api.delete<void>(`/clubs/${clubId}/members/${memberId}`),

  updateRotation: (clubId: string, memberIds: string[]) =>
    api.put<void>(`/clubs/${clubId}/rotation`, { memberIds }),

  updateColor: (clubId: string, memberId: string, color: string) =>
    api.patch<ClubMember>(`/clubs/${clubId}/members/${memberId}/color`, { color }),

  updatePublicVisibility: (clubId: string, isPubliclyViewable: boolean) =>
    api.patch<ClubDetail>(`/clubs/${clubId}/public-visibility`, { isPubliclyViewable }),

  updateReviewsPublic: (clubId: string, memberId: string, reviewsPublic: boolean) =>
    api.patch<ClubMember>(`/clubs/${clubId}/members/${memberId}/reviews-public`, { reviewsPublic }),

  updateWatchlistPublic: (clubId: string, memberId: string, watchlistPublic: boolean) =>
    api.patch<ClubMember>(`/clubs/${clubId}/members/${memberId}/watchlist-public`, { watchlistPublic }),

  updateLanguagePreferences: (clubId: string, preferredLanguages: string[], ignoredLanguages: string[]) =>
    api.patch<ClubDetail>(`/clubs/${clubId}/language-preferences`, { preferredLanguages, ignoredLanguages }),

  getRatingScales: (clubId: string) => api.get<RatingScale[]>(`/clubs/${clubId}/rating-scales`),

  updateRatingOption: (clubId: string, optionId: string, body: { label?: string; color?: string; emoji?: string }) =>
    api.patch<RatingOption>(`/clubs/${clubId}/rating-options/${optionId}`, body),

  updateRatingOptionOrder: (clubId: string, scaleId: string, optionIds: string[]) =>
    api.put<void>(`/clubs/${clubId}/rating-scales/${scaleId}/order`, { optionIds }),

  createRatingOption: (clubId: string, scaleId: string, label: string, color: string, emoji?: string) =>
    api.post<RatingOption>(`/clubs/${clubId}/rating-scales/${scaleId}/options`, { label, color, emoji }),

  deleteRatingOption: (clubId: string, optionId: string, reassignToOptionId: string) =>
    api.delete<void>(
      `/clubs/${clubId}/rating-options/${optionId}?reassignToOptionId=${encodeURIComponent(reassignToOptionId)}`,
    ),
}
