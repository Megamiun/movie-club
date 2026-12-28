import type { SxProps, Theme } from '@mui/material/styles'
import type { ReactNode } from 'react'
import { MotionBox } from './MotionBox'

export function Reveal({ delay = 0, sx, children }: { delay?: number; sx?: SxProps<Theme>; children: ReactNode }) {
  return (
    <MotionBox
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, type: 'spring', stiffness: 160, damping: 20 }}
      sx={sx}
    >
      {children}
    </MotionBox>
  )
}
