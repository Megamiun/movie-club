import { useEffect, useState } from 'react'
import type { Translation } from '../api/types'
import { cachedTranslations, fetchTranslations } from '../utils/translationsCache'

/** Returns [translations] unchanged when already populated; otherwise, while [enabled], lazily fetches and
 * caches the full list. */
export function useTranslations(
  kind: 'movie' | 'series',
  id: string,
  translations: Translation[],
  enabled: boolean,
): Translation[] {
  const cached = cachedTranslations(kind, id)
  const [fetched, setFetched] = useState<Translation[]>()

  useEffect(() => {
    if (!enabled || translations.length > 0 || cached) return
    let cancelled = false
    fetchTranslations(kind, id).then((result) => {
      if (!cancelled) setFetched(result)
    })
    return () => {
      cancelled = true
    }
  }, [kind, id, enabled, translations.length, cached])

  return translations.length > 0 ? translations : (cached ?? fetched ?? translations)
}
