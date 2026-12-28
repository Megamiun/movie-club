/** Codes TMDB uses that have no flag emoji, and that `Intl` names by a successor or not at all. */
const SPECIAL_COUNTRIES: Record<string, { name: string; flag: string }> = {
  XI: { name: 'Northern Ireland', flag: '🇬🇧' },
  SU: { name: 'Soviet Union', flag: '🏳️' },
  XC: { name: 'Czechoslovakia', flag: '🏳️' },
  XG: { name: 'East Germany', flag: '🏳️' },
  YU: { name: 'Yugoslavia', flag: '🏳️' },
}

/** Converts an ISO 3166-1 alpha-2 code (e.g. "US") into its flag emoji via the regional-indicator-symbol trick --
 * each letter maps to the Unicode regional indicator letter at the same offset from its base code point. */
export function countryFlag(isoCode: string): string {
  const code = isoCode.toUpperCase()
  return (
    SPECIAL_COUNTRIES[code]?.flag ?? code.replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)))
  )
}

const regionNames =
  typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null

export function countryName(isoCode: string): string {
  const code = isoCode.toUpperCase()
  return SPECIAL_COUNTRIES[code]?.name ?? regionNames?.of(code) ?? isoCode
}
