import { Box } from '@mui/material'
import type { RatingOption } from '../../../api/types'
import type { StoryMovie } from '../story'
import { DISPLAY_FONT } from '../units'
import { MovieLink, Pill, Thumb } from './parts'

export interface MovieRow {
  movie: StoryMovie
  /** Its place in the list, when that means something. */
  position?: number
  note?: string
  badges?: (RatingOption | undefined)[]
}

export function MovieList({ rows }: { rows: MovieRow[] }) {
  return (
    <Box
      component="ul"
      sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1.25 }}
    >
      {rows.map(({ movie, position, note, badges }) => (
        <Box component="li" key={movie.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          {position !== undefined && (
            <Box sx={{ minWidth: 26, textAlign: 'center', fontFamily: DISPLAY_FONT, fontSize: 22, lineHeight: 1 }}>
              {position}
            </Box>
          )}
          <Thumb movie={movie} />
          <Box sx={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
            {note && <Box sx={{ fontSize: 12, opacity: 0.65 }}>{note}</Box>}
            <MovieLink movie={movie} />
            {badges && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
                {badges.map((option, index) => (
                  <Pill key={index} option={option} />
                ))}
              </Box>
            )}
          </Box>
        </Box>
      ))}
    </Box>
  )
}
