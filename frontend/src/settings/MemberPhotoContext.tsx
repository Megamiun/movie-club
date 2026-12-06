import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

const STORAGE_KEY = 'movie-club-show-member-photos'

function loadShowPhotos(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

interface MemberPhotoContextValue {
  showPhotos: boolean
  setShowPhotos: (value: boolean) => void
}

const MemberPhotoContext = createContext<MemberPhotoContextValue | null>(null)

/** Personal preference like `RatingDisplayContext`, `localStorage`-persisted. Defaults to off -- initials render
 * consistently everywhere already, while defaulting "on" would look inconsistent until every member has a photo. */
export function MemberPhotoProvider({ children }: { children: ReactNode }) {
  const [showPhotos, setShowPhotosState] = useState(loadShowPhotos)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, String(showPhotos))
  }, [showPhotos])

  const value = useMemo<MemberPhotoContextValue>(
    () => ({ showPhotos, setShowPhotos: setShowPhotosState }),
    [showPhotos],
  )

  return <MemberPhotoContext.Provider value={value}>{children}</MemberPhotoContext.Provider>
}

export function useMemberPhotos() {
  const ctx = useContext(MemberPhotoContext)
  if (!ctx) throw new Error('useMemberPhotos must be used within MemberPhotoProvider')
  return ctx
}
