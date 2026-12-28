import { Box, Button } from '@mui/material'
import { Link } from 'react-router-dom'
import { Backdrop } from './Backdrop'
import { Poster } from './Poster'
import type { Story } from './story'
import { DISPLAY_FONT } from './units'

const MAX_SHOWN = 6

export function UnratedGate({ story, onStart, onClose }: { story: Story; onStart: () => void; onClose: () => void }) {
  const movies = story.stats.unratedMovieIds.map(story.movie)
  const count = movies.length

  return (
    <Box sx={{ position: 'fixed', inset: 0, color: '#fff', zIndex: 'modal', overflowY: 'auto' }}>
      <Box sx={{ position: 'fixed', inset: 0 }}>
        <Backdrop colors={[story.me.color, '#7c5cff']} />
      </Box>
      <Box
        sx={{
          position: 'relative',
          minHeight: '100dvh',
          maxWidth: 460,
          mx: 'auto',
          p: 3,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          textAlign: 'center',
          gap: 3,
        }}
      >
        <Box component="h1" sx={{ m: 0, fontFamily: DISPLAY_FONT, fontWeight: 400, fontSize: 40, lineHeight: 1.1 }}>
          {count === 1 ? 'ONE FILM STILL NEEDS YOUR RATING' : `${count} FILMS STILL NEED YOUR RATING`}
        </Box>
        <Box>Only films you rated count in your Wrapped. Tap one to rate it first.</Box>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'center' }}>
          {movies.slice(0, MAX_SHOWN).map((movie) => (
            <Box
              key={movie.id}
              component={Link}
              to={`/meetings/${movie.meetingId}`}
              sx={{ width: 104, color: 'inherit', textDecoration: 'none', fontSize: 13 }}
            >
              <Poster movie={movie} width={30} sx={{ width: 104, borderRadius: 1, fontSize: 13, mb: 0.75 }} />
              {movie.title}
            </Box>
          ))}
        </Box>
        {count > MAX_SHOWN && <Box>and {count - MAX_SHOWN} more</Box>}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, width: '100%' }}>
          <Button variant="contained" size="large" onClick={onStart}>
            Start anyway
          </Button>
          <Button color="inherit" onClick={onClose}>
            Not now
          </Button>
        </Box>
      </Box>
    </Box>
  )
}
