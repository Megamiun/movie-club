import { moviesApi } from '../api/movies'
import { seriesApi } from '../api/series'
import type { Translation } from '../api/types'

type TranslatableKind = 'movie' | 'series'

const cache = new Map<string, Translation[]>()
const inFlight = new Map<string, Promise<Translation[]>>()

function cacheKey(kind: TranslatableKind, id: string): string {
  return `${kind}:${id}`
}

/** Synchronous read for call sites that can't use `useTranslations` (e.g. CalendarPage's `cardsFor`, which builds
 * data outside a component render). */
export function cachedTranslations(kind: TranslatableKind, id: string): Translation[] | undefined {
  return cache.get(cacheKey(kind, id))
}

export function fetchTranslations(kind: TranslatableKind, id: string): Promise<Translation[]> {
  const key = cacheKey(kind, id)
  const cached = cache.get(key)
  if (cached) return Promise.resolve(cached)

  const pending = inFlight.get(key)
  if (pending) return pending

  const request = (kind === 'movie' ? moviesApi.getTranslations(id) : seriesApi.getTranslations(id))
    .then((translations) => {
      cache.set(key, translations)
      return translations
    })
    .finally(() => inFlight.delete(key))
  inFlight.set(key, request)
  return request
}
