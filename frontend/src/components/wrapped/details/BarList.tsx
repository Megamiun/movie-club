import { Box } from '@mui/material'
import { Fragment, type ReactNode } from 'react'
import { Bar } from './parts'

export interface BarRow {
  icon?: string
  label: string
  note?: string
  value: string
  /** 0 to 1. */
  share: number
  color: string
  /** Goes under the bar, across the whole row. */
  extra?: ReactNode
}

/** One bar per row, with the labels and the values lined up. */
export function BarList({ rows }: { rows: BarRow[] }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'auto minmax(48px, 1fr) auto',
        alignItems: 'center',
        gap: '10px 12px',
      }}
    >
      {rows.map(({ icon, label, note, value, share, color, extra }) => (
        <Fragment key={label}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, lineHeight: 1.25 }}>
            {icon && (
              <Box component="span" aria-hidden sx={{ fontSize: 20, lineHeight: 1 }}>
                {icon}
              </Box>
            )}
            <span>
              {label}
              {note && <Box sx={{ fontSize: 12, opacity: 0.65 }}>{note}</Box>}
            </span>
          </Box>
          <Bar share={share} color={color} />
          <Box sx={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{value}</Box>
          {extra && <Box sx={{ gridColumn: '1 / -1', mb: 0.75 }}>{extra}</Box>}
        </Fragment>
      ))}
    </Box>
  )
}
