import { Box } from '@mui/material'
import type { WrappedOwnRating } from '../../../api/types'
import { Poster } from '../Poster'
import { RatingBadge } from '../RatingBadge'
import { MotionBox } from '../MotionBox'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { DISPLAY_FONT, u } from '../units'

export function CriticsScene({
  story,
  verdicts,
}: {
  story: Story
  verdicts: { label: string; own: WrappedOwnRating }[]
}) {
  const width = verdicts.length > 1 ? 34 : 48

  return (
    <SceneFrame kicker="IMDb had its say. You disagreed." headline="You vs the world" headlineSize={12}>
      {verdicts.map(({ label, own }, index) => {
        const movie = story.movie(own.movieId)
        return (
          <MotionBox
            key={label}
            initial={{ opacity: 0, x: index % 2 === 0 ? '-60%' : '60%' }}
            animate={{ opacity: 1, x: '0%' }}
            transition={{ delay: 0.8 + index * 1.1, type: 'spring', stiffness: 90, damping: 15 }}
            sx={{
              display: 'flex',
              flexDirection: verdicts.length === 1 ? 'column' : index % 2 === 0 ? 'row' : 'row-reverse',
              alignItems: 'center',
              gap: u(5),
            }}
          >
            <Poster movie={movie} width={width} />
            <Box sx={{ width: u(44), fontSize: u(4.2) }}>
              <Box sx={{ fontWeight: 600, opacity: 0.8 }}>{label}</Box>
              <Box sx={{ my: u(1.5), fontSize: u(5), fontWeight: 700, lineHeight: 1.2 }}>{movie.title}</Box>
              <Box sx={{ mb: u(2) }}>
                IMDb{' '}
                <Box component="span" sx={{ fontFamily: DISPLAY_FONT, fontSize: u(8), verticalAlign: 'middle' }}>
                  {movie.imdbRating?.toFixed(1)}
                </Box>
              </Box>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: u(1.5), justifyContent: 'center' }}>
                <RatingBadge option={story.option(own.rating.qualityOptionId)} />
                <RatingBadge option={story.option(own.rating.sentimentOptionId)} />
              </Box>
            </Box>
          </MotionBox>
        )
      })}
    </SceneFrame>
  )
}
