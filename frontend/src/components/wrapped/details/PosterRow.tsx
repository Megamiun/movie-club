import { Box } from '@mui/material'
import { Link } from 'react-router-dom'
import type { StoryMovie } from '../story'
import { Hint } from './Hint'
import { Thumb } from './parts'

/** Posters alone, for when there are too many films to name. The title shows on hover, with the note under it. */
export function PosterRow({ movies, note }: { movies: StoryMovie[]; note?: (movie: StoryMovie) => string }) {
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
      {movies.map((movie) => (
        <Hint key={movie.id} title={[movie.title, note?.(movie)].filter(Boolean).join('\n')}>
          <Box component={Link} to={`/meetings/${movie.meetingId}`} sx={{ display: 'block' }}>
            <Thumb movie={movie} width={28} />
          </Box>
        </Hint>
      ))}
    </Box>
  )
}
