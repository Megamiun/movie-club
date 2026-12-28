import { Box } from '@mui/material'
import { Fragment, type ReactNode } from 'react'
import { DISPLAY_FONT } from '../units'

export interface YearRow {
  year: number
  content: ReactNode
}

export function YearRows({ rows }: { rows: YearRow[] }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', alignItems: 'center', gap: '12px 16px' }}>
      {rows.map(({ year, content }) => (
        <Fragment key={year}>
          <Box sx={{ fontFamily: DISPLAY_FONT, fontSize: 18, lineHeight: 1.2 }}>{year}</Box>
          <Box sx={{ minWidth: 0 }}>{content}</Box>
        </Fragment>
      ))}
    </Box>
  )
}
