import { Box } from '@mui/material'
import { motion } from 'motion/react'
import type { WrappedCompanion } from '../../../api/types'
import { CountUp } from '../CountUp'
import { Portrait } from '../Portrait'
import { Poster } from '../Poster'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story, StoryPerson } from '../story'
import { DISPLAY_FONT, u } from '../units'

function ApprovalRing({
  person,
  liked,
  rated,
  delay,
}: {
  person: StoryPerson
  liked: number
  rated: number
  delay: number
}) {
  return (
    <Box sx={{ position: 'relative', width: u(36), height: u(36), display: 'grid', placeItems: 'center' }}>
      <Box component="svg" viewBox="0 0 100 100" sx={{ position: 'absolute', inset: 0, rotate: '-90deg' }} aria-hidden>
        <circle cx={50} cy={50} r={46} fill="none" stroke="rgba(255, 255, 255, 0.18)" strokeWidth={6} />
        <motion.circle
          cx={50}
          cy={50}
          r={46}
          fill="none"
          stroke={person.color}
          strokeWidth={6}
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: liked / rated }}
          transition={{ delay, duration: 1.4, ease: 'easeOut' }}
        />
      </Box>
      <Portrait person={person} size={27} ring={false} />
    </Box>
  )
}

export function ReceptionScene({ story, companion }: { story: Story; companion: WrappedCompanion }) {
  const them = story.person(companion.memberId)
  const { hitMovieId, flopMovieId } = story.stats
  const sides = [
    {
      person: them,
      liked: companion.ownPicksLiked,
      rated: companion.ownPicksRated,
      name: them.firstName,
      picks: 'on your picks',
    },
    {
      person: story.me,
      liked: companion.theirPicksLiked,
      rated: companion.theirPicksRated,
      name: 'You',
      picks: `on ${them.firstName}'s picks`,
    },
  ].filter(({ rated }) => rated > 0)
  const results = [
    { id: hitMovieId, label: 'Your biggest hit' },
    { id: flopMovieId, label: 'Your biggest flop' },
  ].filter((result): result is { id: string; label: string } => result.id !== undefined)

  return (
    <SceneFrame kicker="Popcorn or tomatoes?" headline="Did your picks land?" headlineSize={12}>
      <Box sx={{ display: 'flex', gap: u(8) }}>
        {sides.map(({ person, liked, rated, name, picks }, index) => (
          <Reveal
            key={person.id}
            delay={0.7 + index * 0.4}
            sx={{ width: u(36), display: 'flex', flexDirection: 'column', alignItems: 'center', fontSize: u(3.8) }}
          >
            <ApprovalRing person={person} liked={liked} rated={rated} delay={1 + index * 0.4} />
            <Box sx={{ mt: u(2), fontFamily: DISPLAY_FONT, fontSize: u(11), lineHeight: 1.2 }}>
              <CountUp to={Math.round((liked / rated) * 100)} delay={1 + index * 0.4} />%
            </Box>
            <strong>
              {name}
              <br />
              {picks}
            </strong>
            <Box sx={{ opacity: 0.8 }}>
              liked {liked} of {rated}
            </Box>
          </Reveal>
        ))}
      </Box>
      <Box sx={{ display: 'flex', gap: u(8) }}>
        {results.map(({ id, label }, index) => {
          const movie = story.movie(id)
          return (
            <Reveal
              key={id}
              delay={2.6 + index * 0.4}
              sx={{ width: u(36), display: 'flex', flexDirection: 'column', alignItems: 'center', fontSize: u(3.6) }}
            >
              <Poster movie={movie} width={20} sx={{ mb: u(2) }} />
              <Box sx={{ opacity: 0.8 }}>{label}</Box>
              <Box
                component="strong"
                sx={{
                  minHeight: u(3.6 * 1.5 * 2),
                  lineHeight: 1.5,
                  display: '-webkit-box',
                  WebkitBoxOrient: 'vertical',
                  WebkitLineClamp: 2,
                  overflow: 'hidden',
                }}
              >
                {movie.title}
              </Box>
            </Reveal>
          )
        })}
      </Box>
    </SceneFrame>
  )
}
