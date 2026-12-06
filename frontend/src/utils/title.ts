import type { DisplayTitlePreference, Translation } from '../api/types'

export interface TitledMedia {
  originalTitle: string
  originalLanguage: string | null
  translations: Translation[]
  customTitle: string | null
  displayTitlePreference: DisplayTitlePreference
  displayLanguageCode: string | null
}

export interface LanguagePreferences {
  preferredLanguages: string[]
  ignoredLanguages: string[]
}

/** Splits a bare ("pt") or language-region ("pt-BR") preference entry so callers can match each part against a
 * `Translation`'s separate `languageCode`/`countryCode`. Case-insensitive, since entries saved before
 * normalization (see `utils/language.ts`) may not be lowercase/uppercase. */
function splitLanguagePreference(entry: string): { language: string; region: string | null } {
  const [language, region] = entry.split('-')
  return { language: language.toLowerCase(), region: region ? region.toUpperCase() : null }
}

function matchesTranslation(translation: Translation, preference: string): boolean {
  const { language, region } = splitLanguagePreference(preference)
  return translation.languageCode.toLowerCase() === language && (region === null || translation.countryCode.toUpperCase() === region)
}

/** Whether [languageCode] (always a bare code here) is covered by any entry in [ignoredLanguages] -- a
 * region-qualified entry still matches by its language part alone. */
function isIgnoredLanguage(languageCode: string, ignoredLanguages: string[]): boolean {
  return ignoredLanguages.some((entry) => splitLanguagePreference(entry).language === languageCode.toLowerCase())
}

/**
 * CUSTOM wins outright when set. Otherwise the original title wins unless its language is ignored by the club;
 * only then does LANGUAGE (if set) or the club's preferred languages (first match, in rank order) take over --
 * falling back to the original rather than an unrequested translation if nothing matches.
 */
/**
 * Whether resolving [media]'s title would actually need its `translations` list -- mirrors `resolveTitle`'s own
 * short-circuit without duplicating the full resolution. Used to decide whether a pick from the meetings/calendar
 * response (which ships an empty `translations` placeholder, see MeetingDtos.kt's includeTranslations) needs its
 * full list backfilled from the movie/series' detail endpoint.
 */
export function needsTranslations(media: TitledMedia, club: LanguagePreferences): boolean {
  if (media.displayTitlePreference === 'CUSTOM' && media.customTitle) return false
  return Boolean(media.originalLanguage) && isIgnoredLanguage(media.originalLanguage!, club.ignoredLanguages)
}

export function resolveTitle(media: TitledMedia, club: LanguagePreferences): string {
  if (media.displayTitlePreference === 'CUSTOM' && media.customTitle) {
    return media.customTitle
  }

  if (!media.originalLanguage || !isIgnoredLanguage(media.originalLanguage, club.ignoredLanguages)) {
    return media.originalTitle
  }

  if (media.displayTitlePreference === 'LANGUAGE' && media.displayLanguageCode) {
    const picked = media.translations.find((t) => t.languageCode === media.displayLanguageCode)
    if (picked) return picked.title
  }

  for (const lang of club.preferredLanguages) {
    const match = media.translations.find((t) => matchesTranslation(t, lang))
    if (match) return match.title
  }
  return media.originalTitle
}
