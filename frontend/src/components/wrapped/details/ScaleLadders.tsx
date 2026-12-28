import { Box } from '@mui/material'
import type { RatingOption } from '../../../api/types'
import { Pill } from './parts'

export interface Ladder {
  title: string
  /** Best first. */
  options: (RatingOption | undefined)[]
  chosenId: string | undefined
}

/** The rating scales side by side, with the chosen step of each lit up. */
export function ScaleLadders({ ladders }: { ladders: Ladder[] }) {
  return (
    <Box sx={{ display: 'flex', gap: 1 }}>
      {ladders.map(({ title, options, chosenId }) => (
        <Box
          key={title}
          sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}
        >
          <Box sx={{ fontWeight: 700 }}>{title}</Box>
          {options.map((option, index) => (
            <Box
              key={index}
              aria-current={option?.id === chosenId || undefined}
              sx={
                option?.id === chosenId
                  ? { maxWidth: '100%', transform: 'scale(1.1)', my: 0.25 }
                  : { maxWidth: '100%', opacity: 0.28 }
              }
            >
              <Pill option={option} />
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  )
}
