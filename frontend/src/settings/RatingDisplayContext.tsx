import { useMediaQuery } from '@mui/material'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type RatingFillWith = 'emoji' | 'description' | 'none'

interface RatingDisplaySettings {
  gradientPercent: number
  fillWith: RatingFillWith | null
}

interface RatingDisplayContextValue {
  gradientPercent: number
  fillWith: RatingFillWith
  setGradientPercent: (value: number) => void
  setFillWith: (value: RatingFillWith) => void
}

const STORAGE_KEY = 'movie-club-rating-display-v2'
const ROOMY_SCREEN_QUERY = '(min-width: 900px)'
const DEFAULTS: RatingDisplaySettings = { gradientPercent: 20, fillWith: null }

function isFillWith(value: unknown): value is RatingFillWith {
  return value === 'emoji' || value === 'description' || value === 'none'
}

function loadSettings(): RatingDisplaySettings {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return DEFAULTS
  try {
    const parsed = JSON.parse(raw)
    return {
      gradientPercent: typeof parsed.gradientPercent === 'number' ? parsed.gradientPercent : DEFAULTS.gradientPercent,
      fillWith: isFillWith(parsed.fillWith) ? parsed.fillWith : null,
    }
  } catch {
    return DEFAULTS
  }
}

const RatingDisplayContext = createContext<RatingDisplayContextValue | null>(null)

/** Purely a personal display preference (like a theme toggle), not club data -- kept in localStorage rather than
 * on Member server-side, since it doesn't need to be shared with or visible to anyone else. `fillWith` stays null
 * until the viewer picks one, so the screen-width default applies to them: no text on small screens, description on
 * roomy ones. */
export function RatingDisplayProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<RatingDisplaySettings>(loadSettings)
  const roomy = useMediaQuery(ROOMY_SCREEN_QUERY, { noSsr: true })

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  }, [settings])

  const value = useMemo<RatingDisplayContextValue>(
    () => ({
      gradientPercent: settings.gradientPercent,
      fillWith: settings.fillWith ?? (roomy ? 'description' : 'none'),
      setGradientPercent: (gradientPercent) => setSettings((s) => ({ ...s, gradientPercent })),
      setFillWith: (fillWith) => setSettings((s) => ({ ...s, fillWith })),
    }),
    [settings, roomy],
  )

  return <RatingDisplayContext.Provider value={value}>{children}</RatingDisplayContext.Provider>
}

export function useRatingDisplay() {
  const ctx = useContext(RatingDisplayContext)
  if (!ctx) throw new Error('useRatingDisplay must be used within RatingDisplayProvider')
  return ctx
}
