/** A region-qualified code (e.g. "pt-BR") is still accepted via free text, see `parseLanguageCode`. */
export const ISO_639_1_CODES = [
  'aa',
  'ab',
  'ae',
  'af',
  'ak',
  'am',
  'an',
  'ar',
  'as',
  'av',
  'ay',
  'az',
  'ba',
  'be',
  'bg',
  'bh',
  'bi',
  'bm',
  'bn',
  'bo',
  'br',
  'bs',
  'ca',
  'ce',
  'ch',
  'co',
  'cr',
  'cs',
  'cu',
  'cv',
  'cy',
  'da',
  'de',
  'dv',
  'dz',
  'ee',
  'el',
  'en',
  'eo',
  'es',
  'et',
  'eu',
  'fa',
  'ff',
  'fi',
  'fj',
  'fo',
  'fr',
  'fy',
  'ga',
  'gd',
  'gl',
  'gn',
  'gu',
  'gv',
  'ha',
  'he',
  'hi',
  'ho',
  'hr',
  'ht',
  'hu',
  'hy',
  'hz',
  'ia',
  'id',
  'ie',
  'ig',
  'ii',
  'ik',
  'io',
  'is',
  'it',
  'iu',
  'ja',
  'jv',
  'ka',
  'kg',
  'ki',
  'kj',
  'kk',
  'kl',
  'km',
  'kn',
  'ko',
  'kr',
  'ks',
  'ku',
  'kv',
  'kw',
  'ky',
  'la',
  'lb',
  'lg',
  'li',
  'ln',
  'lo',
  'lt',
  'lu',
  'lv',
  'mg',
  'mh',
  'mi',
  'mk',
  'ml',
  'mn',
  'mr',
  'ms',
  'mt',
  'my',
  'na',
  'nb',
  'nd',
  'ne',
  'ng',
  'nl',
  'nn',
  'no',
  'nr',
  'nv',
  'ny',
  'oc',
  'oj',
  'om',
  'or',
  'os',
  'pa',
  'pi',
  'pl',
  'ps',
  'pt',
  'qu',
  'rm',
  'rn',
  'ro',
  'ru',
  'rw',
  'sa',
  'sc',
  'sd',
  'se',
  'sg',
  'si',
  'sk',
  'sl',
  'sm',
  'sn',
  'so',
  'sq',
  'sr',
  'ss',
  'st',
  'su',
  'sv',
  'sw',
  'ta',
  'te',
  'tg',
  'th',
  'ti',
  'tk',
  'tl',
  'tn',
  'to',
  'tr',
  'ts',
  'tt',
  'tw',
  'ty',
  'ug',
  'uk',
  'ur',
  'uz',
  've',
  'vi',
  'vo',
  'wa',
  'wo',
  'xh',
  'yi',
  'yo',
  'za',
  'zh',
  'zu',
]

const languageNames =
  typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'language' }) : null
const regionNames =
  typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null

/** Splits a bare ("pt") or language-region ("pt-BR") code into its parts. Returns null if not shaped like one. */
function parseLanguageCode(code: string): { language: string; region: string | null } | null {
  const match = /^([a-z]{2,3})(?:-([a-z]{2}))?$/i.exec(code.trim())
  if (!match) return null
  return { language: match[1].toLowerCase(), region: match[2] ? match[2].toUpperCase() : null }
}

/** Re-joins a parsed code into canonical form (lowercase language, uppercase region), to normalize user input
 * before it's persisted. */
export function normalizeLanguageCode(code: string): string | null {
  const parsed = parseLanguageCode(code)
  if (!parsed) return null
  return parsed.region ? `${parsed.language}-${parsed.region}` : parsed.language
}

/** Human-readable name via Intl.DisplayNames (e.g. "pt-BR" -> "Brazilian Portuguese"); falls back to the raw
 * code when unavailable or unrecognized. */
export function languageName(code: string): string {
  const parsed = parseLanguageCode(code)
  if (!parsed || !languageNames) return code
  try {
    return languageNames.of(parsed.region ? `${parsed.language}-${parsed.region}` : parsed.language) ?? code
  } catch {
    return code
  }
}

/** Whether [code] is a real, recognized language (optionally with a real region) -- an unrecognized subtag comes
 * back unchanged from `Intl.DisplayNames.of`, which is how a non-match is detected. Falls back to just checking
 * the shape when Intl is unavailable. */
export function isValidLanguageCode(code: string): boolean {
  const parsed = parseLanguageCode(code)
  if (!parsed) return false
  if (!languageNames) return true
  try {
    if (languageNames.of(parsed.language)?.toLowerCase() === parsed.language) return false
    if (parsed.region && regionNames && regionNames.of(parsed.region)?.toLowerCase() === parsed.region.toLowerCase())
      return false
    return true
  } catch {
    return false
  }
}
