import { Box } from '@mui/material'
import type { ReactNode } from 'react'

/** A second part of a panel, under its own heading. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box
      component="section"
      sx={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gap: 1.5,
        pt: 2,
        borderTop: '1px solid rgba(255, 255, 255, 0.12)',
      }}
    >
      <Box component="h3" sx={{ m: 0, fontSize: 14, fontWeight: 700 }}>
        {title}
      </Box>
      {children}
    </Box>
  )
}
