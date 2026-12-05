import type { MovieHighlight, Translation } from '../api/types'
import { needsTranslations, resolveTitle, type LanguagePreferences } from '../utils/title'
import { useTranslations } from './useTranslations'

const EMPTY_TRANSLATIONS: Translation[] = []

/** Resolves a dashboard [MovieHighlight]'s display title through the same club-language-aware `resolveTitle`
 * every other movie reference in the app uses, lazily backfilling `translations` -- never shipped on a
 * highlight, see `MovieHighlight`'s own doc comment -- only once the original title turns out to be ignored by
 * the club and a translation is actually needed. Always calls `useTranslations` (stable hook order) even when
 * [highlight] is missing, so this is safe to call unconditionally in a component that may render before its
 * data has loaded. */
export function useMovieHighlightTitle(highlight: MovieHighlight | null | undefined, club: LanguagePreferences): string {
  const media = highlight ? { ...highlight, translations: EMPTY_TRANSLATIONS } : null
  const enabled = media != null && needsTranslations(media, club)
  const translations = useTranslations('movie', highlight?.movieId ?? '', EMPTY_TRANSLATIONS, enabled)
  if (!highlight) return '—'
  return resolveTitle({ ...highlight, translations }, club)
}
