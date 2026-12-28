import type { MovieHighlight, Translation } from '../api/types'
import { needsTranslations, resolveTitle, type LanguagePreferences } from '../utils/title'
import { useTranslations } from './useTranslations'

const EMPTY_TRANSLATIONS: Translation[] = []

/** Resolves a highlight's title via `resolveTitle`, lazily backfilling `translations` (never shipped on a
 * highlight) only if the original title turns out to be ignored by the club. Calls `useTranslations`
 * unconditionally, even with no [highlight], to keep hook order stable. */
export function useMovieHighlightTitle(
  highlight: MovieHighlight | null | undefined,
  club: LanguagePreferences,
): string {
  const media = highlight ? { ...highlight, translations: EMPTY_TRANSLATIONS } : null
  const enabled = media != null && needsTranslations(media, club)
  const translations = useTranslations('movie', highlight?.movieId ?? '', EMPTY_TRANSLATIONS, enabled)
  if (!highlight) return '—'
  return resolveTitle({ ...highlight, translations }, club)
}
