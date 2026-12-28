import { createContext, useContext } from 'react'

export type RatingFillWith = 'emoji' | 'description' | 'none'

export interface RatingDisplayContextValue {
  gradientPercent: number
  fillWith: RatingFillWith
  setGradientPercent: (value: number) => void
  setFillWith: (value: RatingFillWith) => void
}

export const RatingDisplayContext = createContext<RatingDisplayContextValue | null>(null)

export function useRatingDisplay() {
  const ctx = useContext(RatingDisplayContext)
  if (!ctx) throw new Error('useRatingDisplay must be used within RatingDisplayProvider')
  return ctx
}
