import { Box } from '@mui/material'
import type { RatingOption } from '../../api/types'
import { contrastTextColor } from '../../utils/color'
import { u } from './units'

export function RatingBadge({ option, size = 4 }: { option: RatingOption | undefined; size?: number }) {
  if (!option) return null
  return (
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: u(size * 0.35),
        px: u(size * 0.7),
        py: u(size * 0.3),
        borderRadius: 99,
        bgcolor: option.color,
        color: contrastTextColor(option.color),
        fontSize: u(size),
        fontWeight: 700,
        whiteSpace: 'nowrap',
      }}
    >
      {option.emoji && <span>{option.emoji}</span>}
      {option.label}
    </Box>
  )
}
