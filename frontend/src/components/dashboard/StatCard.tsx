import { Paper, Typography } from '@mui/material'
import type { ReactNode } from 'react'

interface Props {
  label: string
  value: ReactNode
  subtitle?: ReactNode
}

export function StatCard({ label, value, subtitle }: Props) {
  return (
    <Paper variant="outlined" sx={{ p: 2, textAlign: 'center', flex: '1 1 160px', minWidth: 160 }}>
      <Typography variant="overline" color="text.secondary" sx={{ display: 'block' }}>
        {label}
      </Typography>
      <Typography variant="h6" sx={{ fontWeight: 600 }}>
        {value}
      </Typography>
      {subtitle && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          {subtitle}
        </Typography>
      )}
    </Paper>
  )
}
