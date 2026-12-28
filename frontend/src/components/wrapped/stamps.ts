import type { WrappedStats } from '../../api/types'
import { countryFlag, countryName } from '../../utils/country'

const MAX_STAMPS = 9
const TILTS = [-9, 6, -4, 8, -7, 4, -5, 9, -3]

export interface Stamp {
  code: string
  flag: string
  name: string
  note: string
  isNew: boolean
  isRound: boolean
  /** Degrees. */
  tilt: number
}

/** Most watched first. New countries always earn a stamp, even when nine others were watched more. */
export function passportStamps(passport: NonNullable<WrappedStats['passport']>): Stamp[] {
  const isNew = (code: string) => passport.newCountries.includes(code)
  return passport.countries
    .toSorted((a, b) => Number(isNew(b.label)) - Number(isNew(a.label)))
    .slice(0, MAX_STAMPS)
    .toSorted((a, b) => b.count - a.count)
    .map(({ label, count }, index) => ({
      code: label,
      flag: countryFlag(label),
      name: countryName(label),
      note: isNew(label) ? 'First visit' : String(count),
      isNew: isNew(label),
      isRound: index % 2 === 0,
      tilt: TILTS[index],
    }))
}
