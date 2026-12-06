const STORAGE_KEY = 'movieclub.lastVisitedClubId'

/** Persists the last club visited, so a returning member can be redirected there instead of the bare club list. */
export function getLastVisitedClubId(): string | null {
  return localStorage.getItem(STORAGE_KEY)
}

export function setLastVisitedClubId(clubId: string): void {
  localStorage.setItem(STORAGE_KEY, clubId)
}
