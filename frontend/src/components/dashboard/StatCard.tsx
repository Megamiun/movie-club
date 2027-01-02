import { Paper, Typography } from '@mui/material'
import type { ReactNode } from 'react'

interface Props {
  label: string
  value: ReactNode
  /** The total `value` is part of, on its own line because both together don't fit a phone. */
  outOf?: string
  subtitle?: ReactNode
}

export function StatCard({ label, value, outOf, subtitle }: Props) {
  return (
    <Paper variant="outlined" sx={{ p: 2, textAlign: 'center', height: '100%', minWidth: 0 }}>
      <Typography variant="overline" color="text.secondary" sx={{ display: 'block' }}>
        {label}
      </Typography>
      <Typography variant="h6" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
        {value}
      </Typography>
      {outOf && (
        <Typography variant="body2" color="text.secondary">
          {outOf}
        </Typography>
      )}
      {subtitle && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          {subtitle}
        </Typography>
      )}
    </Paper>
  )
}
