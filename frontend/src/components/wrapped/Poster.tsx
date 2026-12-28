import { Box } from '@mui/material'
import type { SxProps, Theme } from '@mui/material/styles'
import type { StoryMovie } from './story'
import { posterAt, u } from './units'

/** [width] is in stage units (see `u`). */
export function Poster({ movie, width, sx }: { movie: StoryMovie; width: number; sx?: SxProps<Theme> }) {
  const frame = {
    width: u(width),
    aspectRatio: '2 / 3',
    borderRadius: u(1.8),
    boxShadow: '0 12px 40px rgba(0, 0, 0, 0.55)',
    flexShrink: 0,
  }
  if (!movie.posterUrl) {
    return (
      <Box
        sx={[
          frame,
          { bgcolor: '#2a2540', p: u(2), display: 'grid', placeItems: 'center', textAlign: 'center', fontSize: u(3.4) },
          ...(Array.isArray(sx) ? sx : [sx]),
        ]}
      >
        {movie.title}
      </Box>
    )
  }
  return (
    <Box
      component="img"
      src={posterAt(movie.posterUrl, width > 30 ? 500 : 342)}
      alt={movie.title}
      draggable={false}
      sx={[frame, { display: 'block', objectFit: 'cover', bgcolor: '#2a2540' }, ...(Array.isArray(sx) ? sx : [sx])]}
    />
  )
}
