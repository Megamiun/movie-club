import { Avatar, Box } from '@mui/material'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { RatingOption } from '../../../api/types'
import { contrastTextColor } from '../../../utils/color'
import { initials } from '../../../utils/members'
import { MotionBox } from '../MotionBox'
import type { StoryMovie, StoryPerson } from '../story'
import { DISPLAY_FONT, posterAt } from '../units'

const TRACK = 'rgba(255, 255, 255, 0.14)'

export function Thumb({ movie, width = 40 }: { movie: StoryMovie; width?: number }) {
  return (
    <Box
      component={movie.posterUrl ? 'img' : 'div'}
      {...(movie.posterUrl ? { src: posterAt(movie.posterUrl, 185), alt: '', loading: 'lazy' } : {})}
      sx={{
        width,
        aspectRatio: '2 / 3',
        objectFit: 'cover',
        borderRadius: 1,
        bgcolor: '#2a2540',
        flexShrink: 0,
      }}
    />
  )
}

export function MovieLink({ movie }: { movie: StoryMovie }) {
  return (
    <Box
      component={Link}
      to={`/meetings/${movie.meetingId}`}
      sx={{
        color: 'inherit',
        fontWeight: 700,
        textDecoration: 'none',
        textWrap: 'balance',
        '&:hover, &:focus-visible': { textDecoration: 'underline' },
      }}
    >
      {movie.title}
    </Box>
  )
}

export function Pill({ option }: { option: RatingOption | undefined }) {
  if (!option) return null
  return (
    <Box
      component="span"
      sx={{
        px: 1,
        py: 0.25,
        borderRadius: 99,
        bgcolor: option.color,
        color: contrastTextColor(option.color),
        fontSize: 12,
        fontWeight: 700,
        maxWidth: '100%',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {option.emoji} {option.label}
    </Box>
  )
}

export function Face({ person, size }: { person: StoryPerson; size: number }) {
  return (
    <Avatar
      src={person.photoUrl ?? undefined}
      alt={person.name}
      sx={{
        width: size,
        height: size,
        bgcolor: person.color,
        color: '#15111f',
        fontFamily: DISPLAY_FONT,
        fontSize: size * 0.42,
        boxShadow: `0 0 0 2px ${person.color}`,
      }}
    >
      {initials(person.name)}
    </Avatar>
  )
}

export function Bar({ share, color, height = 10 }: { share: number; color: string; height?: number }) {
  return (
    <Box aria-hidden sx={{ height, borderRadius: 99, bgcolor: TRACK, overflow: 'hidden' }}>
      <MotionBox
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ delay: 0.8, duration: 0.7, ease: 'easeOut' }}
        sx={{ width: `${share * 100}%`, height: '100%', borderRadius: 99, bgcolor: color, transformOrigin: 'left' }}
      />
    </Box>
  )
}

/** One big figure with what it stands for. */
export function Figure({ value, children }: { value: string; children: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
      <Box sx={{ fontFamily: DISPLAY_FONT, fontSize: 28, lineHeight: 1.15 }}>{value}</Box>
      <Box sx={{ opacity: 0.75 }}>{children}</Box>
    </Box>
  )
}
