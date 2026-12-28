import { Box } from '@mui/material'
import type { WrappedStats } from '../../../api/types'
import { countryFlag, countryName } from '../../../utils/country'
import { CountUp } from '../CountUp'
import { MotionBox } from '../MotionBox'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { u } from '../units'

const MAX_STAMPS = 9
const TILTS = [-9, 6, -4, 8, -7, 4, -5, 9, -3]

type Passport = NonNullable<WrappedStats['passport']>

export function PassportScene({ story, passport }: { story: Story; passport: Passport }) {
  const isNew = (code: string) => passport.newCountries.includes(code)
  // New countries always earn a stamp, even when nine others were watched more.
  const stamps = passport.countries
    .toSorted((a, b) => Number(isNew(b.label)) - Number(isNew(a.label)))
    .slice(0, MAX_STAMPS)
    .toSorted((a, b) => b.count - a.count)
  const newCount = passport.newCountries.length

  return (
    <SceneFrame
      kicker="You travelled to"
      headline={
        <>
          <CountUp to={passport.countries.length} delay={0.4} />{' '}
          {passport.countries.length === 1 ? 'country' : 'countries'}
        </>
      }
      headlineSize={18}
    >
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, auto)', gap: u(3), justifyContent: 'center' }}>
        {stamps.map(({ label, count }, index) => (
          <MotionBox
            key={label}
            initial={{ scale: 2.4, opacity: 0, rotate: TILTS[index] * 3 }}
            animate={{ scale: 1, opacity: 1, rotate: TILTS[index] }}
            transition={{ delay: 0.9 + index * 0.25, duration: 0.25, ease: 'easeIn' }}
            sx={{
              width: u(26),
              height: u(26),
              borderRadius: index % 2 === 0 ? '50%' : u(3),
              border: `${u(0.6)} double`,
              borderColor: isNew(label) ? story.me.color : 'rgba(255, 255, 255, 0.6)',
              color: isNew(label) ? story.me.color : '#fff',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: u(3),
              fontWeight: 700,
              lineHeight: 1.2,
              textTransform: 'uppercase',
            }}
          >
            <Box sx={{ fontSize: u(8.5), lineHeight: 1.1 }}>{countryFlag(label)}</Box>
            <Box sx={{ maxWidth: u(22) }}>{countryName(label)}</Box>
            {isNew(label) ? 'First visit' : count}
          </MotionBox>
        ))}
      </Box>
      {newCount > 0 && (
        <Reveal delay={1.2 + stamps.length * 0.25} sx={{ fontSize: u(4.8), fontWeight: 600, color: story.me.color }}>
          {newCount === 1 ? 'One you had never visited' : `${newCount} you had never visited`} with the club
        </Reveal>
      )}
    </SceneFrame>
  )
}
