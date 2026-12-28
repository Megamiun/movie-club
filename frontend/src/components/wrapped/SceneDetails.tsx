import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import { MotionBox } from './MotionBox'
import { DISPLAY_FONT } from './units'

export function SceneDetails({ title, content }: { title: string; content: ReactNode }) {
  return (
    <MotionBox
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: 0.6 }}
      sx={{
        maxHeight: 'calc(100dvh - 64px)',
        overflowY: 'auto',
        scrollbarWidth: 'thin',
        scrollbarColor: 'rgba(255, 255, 255, 0.3) transparent',
        containerType: 'inline-size',
        borderRadius: 4,
        bgcolor: 'rgba(12, 10, 20, 0.6)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
      }}
    >
      <Box sx={{ p: 2.5, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2, fontSize: 14 }}>
        <Box
          component="h2"
          sx={{ m: 0, fontFamily: DISPLAY_FONT, fontSize: 22, fontWeight: 400, lineHeight: 1.2, textWrap: 'balance' }}
        >
          {title}
        </Box>
        {content}
      </Box>
    </MotionBox>
  )
}
