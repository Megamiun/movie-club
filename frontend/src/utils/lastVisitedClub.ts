const STORAGE_KEY = 'movieclub.lastVisitedClubId'

/** Updated by `ClubLayout` on every club-scoped page visit; read by the app's root route to send a returning
 * member straight back into their last club instead of always landing on the bare club list. "The person can
 * change it" just by visiting a different club -- no separate "set as home" control. */
export function getLastVisitedClubId(): string | null {
  return localStorage.getItem(STORAGE_KEY)
}

export function setLastVisitedClubId(clubId: string): void {
  localStorage.setItem(STORAGE_KEY, clubId)
}
