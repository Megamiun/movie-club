import TuneIcon from '@mui/icons-material/Tune'
import { Box, IconButton, Popover, Slider, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import { useState } from 'react'
import { useRatingDisplay, type RatingFillWith } from '../../settings/useRatingDisplay'

export function RatingDisplaySettingsButton() {
  const { gradientPercent, fillWith, setGradientPercent, setFillWith } = useRatingDisplay()
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null)

  return (
    <>
      <IconButton size="small" onClick={(e) => setAnchorEl(e.currentTarget)} title="Rating display settings">
        <TuneIcon fontSize="small" />
      </IconButton>
      <Popover
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      >
        <Stack spacing={2} sx={{ p: 2, width: 340, maxWidth: 'calc(100vw - 32px)' }}>
          <Box>
            <Typography variant="caption" color="text.secondary">
              Gradient blend ({gradientPercent}%)
            </Typography>
            <Slider
              size="small"
              value={gradientPercent}
              onChange={(_, value) => setGradientPercent(value as number)}
              min={0}
              max={50}
              step={5}
              marks
            />
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
              Fill with
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              fullWidth
              value={fillWith}
              onChange={(_, value: RatingFillWith | null) => value && setFillWith(value)}
              sx={{ '& .MuiToggleButton-root': { px: 0.5, fontSize: '0.75rem', whiteSpace: 'nowrap' } }}
            >
              <ToggleButton value="emoji">Emoji</ToggleButton>
              <ToggleButton value="description">Description</ToggleButton>
              <ToggleButton value="none">No text</ToggleButton>
            </ToggleButtonGroup>
          </Box>
        </Stack>
      </Popover>
    </>
  )
}
