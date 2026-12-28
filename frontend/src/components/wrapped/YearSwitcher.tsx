import { Box, ButtonBase } from '@mui/material'
import { DISPLAY_FONT } from './units'

/** Beside the stage, under the member switcher. */
export function YearSwitcher({
  years,
  selected,
  onSelect,
}: {
  years: number[]
  selected: number
  onSelect: (year: number) => void
}) {
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 1, mt: 4 }}>
      {years.map((year) => (
        <ButtonBase
          key={year}
          onClick={() => onSelect(year)}
          aria-pressed={year === selected}
          sx={{
            px: 2,
            py: 0.75,
            borderRadius: 99,
            fontFamily: DISPLAY_FONT,
            fontSize: 20,
            opacity: year === selected ? 1 : 0.6,
            bgcolor: year === selected ? 'rgba(255, 255, 255, 0.14)' : 'transparent',
            '&:hover': { opacity: 1 },
          }}
        >
          {year}
        </ButtonBase>
      ))}
    </Box>
  )
}
