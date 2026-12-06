const STORAGE_KEY = 'movieclub.lastVisitedClubId'

/** Updated by `ClubLayout` on every club-scoped page visit; read by the app's root route to send a returning
 * member back into their last club instead of the bare club list. */
export function getLastVisitedClubId(): string | null {
  return localStorage.getItem(STORAGE_KEY)
}

export function setLastVisitedClubId(clubId: string): void {
  localStorage.setItem(STORAGE_KEY, clubId)
}
