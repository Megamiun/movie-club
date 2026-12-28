import { createContext, useContext } from 'react'

export interface MemberPhotoContextValue {
  showPhotos: boolean
  setShowPhotos: (value: boolean) => void
}

export const MemberPhotoContext = createContext<MemberPhotoContextValue | null>(null)

export function useMemberPhotos() {
  const ctx = useContext(MemberPhotoContext)
  if (!ctx) throw new Error('useMemberPhotos must be used within MemberPhotoProvider')
  return ctx
}
