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

/** A preferred/ignored-language entry is either a bare ISO 639-1 code ("pt") or a language-region form
 * ("pt-BR") -- splits on the first "-" so callers can match each part against a `Translation`'s own separate
 * `languageCode`/`countryCode` fields. Case-insensitive on both parts: `languageName`/`isValidLanguageCode`
 * (see `utils/language.ts`) normalize new entries to lowercase-language/uppercase-region on save, but an entry
 * saved before that normalization existed may still be stored some other way, and should still match. */
function splitLanguagePreference(entry: string): { language: string; region: string | null } {
  const [language, region] = entry.split('-')
  return { language: language.toLowerCase(), region: region ? region.toUpperCase() : null }
}

function matchesTranslation(translation: Translation, preference: string): boolean {
  const { language, region } = splitLanguagePreference(preference)
  return translation.languageCode.toLowerCase() === language && (region === null || translation.countryCode.toUpperCase() === region)
}

/** Whether [languageCode] (a bare ISO 639-1 code -- the only form a `Translation.languageCode` or a Movie/Series'
 * own `originalLanguage` ever takes) is covered by any entry in [ignoredLanguages]. A region-qualified ignored
 * entry (e.g. "pt-BR") still matches by its language part alone here, since neither side of this comparison ever
 * carries a region to narrow against. */
function isIgnoredLanguage(languageCode: string, ignoredLanguages: string[]): boolean {
  return ignoredLanguages.some((entry) => splitLanguagePreference(entry).language === languageCode.toLowerCase())
}

/**
 * CUSTOM wins outright when set. Otherwise: if the original title's own language is *not* ignored, it always
 * wins -- LANGUAGE/preferred-language overrides only ever come into play once the original itself is something
 * the club doesn't want to see. Once the original is ignored: LANGUAGE wins if set and a matching translation
 * exists; else try the club's preferred languages in rank order, first match wins; else fall back to the
 * original title anyway -- deliberately not some other, unrequested translation picked at random just because
 * it happens to exist and isn't ignored; the club named which languages it wants, so anything outside that list
 * (including the original, when nothing on the list matched) is no better a guess than the original itself. A
 * preferred/ignored entry may be region-qualified ("pt-BR") to match a specific `Translation.countryCode`, or
 * bare ("pt") to match any region of that language.
 */
/**
 * Whether resolving [media]'s title would actually consult its `translations` list -- mirrors `resolveTitle`'s
 * own short-circuit (CUSTOM wins outright; an original title whose language isn't ignored always wins outright
 * too) without duplicating the full resolution. Used to decide whether a pick embedded in the meetings/calendar
 * response -- which now ships an empty `translations` placeholder, see MeetingDtos.kt's includeTranslations --
 * needs its full list backfilled from the movie/series' own detail endpoint.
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
