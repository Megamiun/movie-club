import type { WrappedStats } from '../../api/types'
import { countryFlag, countryName } from '../../utils/country'

const MAX_STAMPS = 9
/** Always get a stamp, before the new countries. */
const MOST_WATCHED = 5
const LONG_WORD = 11
const TILTS = [-9, 6, -4, 8, -7, 4, -5, 9, -3]

export interface Stamp {
  code: string
  flag: string
  name: string
  note: string
  isNew: boolean
  isRound: boolean
  /** Has a word that needs smaller letters to stay inside the stamp. */
  isLong: boolean
  /** Degrees. */
  tilt: number
}

/** The most watched countries, then the new ones, then any others there is room for. */
export function passportStamps(passport: NonNullable<WrappedStats['passport']>): Stamp[] {
  const isNew = (code: string) => passport.newCountries.includes(code)
  const rest = passport.countries.slice(MOST_WATCHED)
  return [
    ...passport.countries.slice(0, MOST_WATCHED),
    ...rest.filter(({ label }) => isNew(label)),
    ...rest.filter(({ label }) => !isNew(label)),
  ]
    .slice(0, MAX_STAMPS)
    .map(({ label, count }, index) => ({
      code: label,
      flag: countryFlag(label),
      name: countryName(label),
      note: isNew(label) ? 'First visit' : String(count),
      isNew: isNew(label),
      isLong: countryName(label)
        .split(' ')
        .some((word) => word.length >= LONG_WORD),
      isRound: index % 2 === 0,
      tilt: TILTS[index],
    }))
}
