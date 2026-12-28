import { Box } from '@mui/material'
import type { WrappedStats } from '../../../api/types'
import { CountUp } from '../CountUp'
import { MotionBox } from '../MotionBox'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import { passportStamps } from '../stamps'
import type { Story } from '../story'
import { u } from '../units'

type Passport = NonNullable<WrappedStats['passport']>

export function PassportScene({ story, passport }: { story: Story; passport: Passport }) {
  const stamps = passportStamps(passport)
  const newCount = passport.newCountries.length

  return (
    <SceneFrame
      kicker="You travelled to"
      headline={
        <>
          <CountUp to={passport.countries.length} delay={0.4} />
          <br />
          {passport.countries.length === 1 ? 'country' : 'countries'}
        </>
      }
      headlineSize={18}
    >
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, auto)', gap: u(3), justifyContent: 'center' }}>
        {stamps.map(({ code, flag, name, note, isNew, isLong, isRound, tilt }, index) => (
          <MotionBox
            key={code}
            initial={{ scale: 2.4, opacity: 0, rotate: tilt * 3 }}
            animate={{ scale: 1, opacity: 1, rotate: tilt }}
            transition={{ delay: 0.9 + index * 0.25, duration: 0.25, ease: 'easeIn' }}
            sx={{
              width: u(26),
              height: u(26),
              borderRadius: isRound ? '50%' : u(3),
              border: `${u(0.6)} double`,
              borderColor: isNew ? story.me.color : 'rgba(255, 255, 255, 0.6)',
              color: isNew ? story.me.color : '#fff',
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
            <Box sx={{ fontSize: u(8.5), lineHeight: 1.1 }}>{flag}</Box>
            <Box sx={{ maxWidth: u(22), fontSize: isLong ? u(2.6) : undefined }}>{name}</Box>
            {note}
          </MotionBox>
        ))}
      </Box>
      {newCount > 0 && (
        <Reveal delay={1.2 + stamps.length * 0.25} sx={{ fontSize: u(4.8), fontWeight: 600, color: story.me.color }}>
          {newCount === 1 ? 'One you had never visited' : `${newCount} you had never visited`}
          <br />
          with the club
        </Reveal>
      )}
    </SceneFrame>
  )
}
