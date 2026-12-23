import { Box, useTheme } from '@mui/material'
import { useMemo } from 'react'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Bucket } from '../../api/types'

interface Props {
  buckets: Bucket[]
  colorOf: (bucket: Bucket, index: number) => string
  height?: number
  /** Percentage denominator -- defaults to the sum of every bucket shown, but a caller may want percentages
   * computed against a different base (e.g. rated-only, excluding a muted "Not rated" bucket). */
  totalForPercent?: number
}

const MIN_Y_AXIS_WIDTH = 110

/** Single-line category label: Recharts' default tick wraps a label onto a second line whenever it's wider than the axis. */
function AxisLabel({ x, y, payload, fill }: { x?: number; y?: number; payload?: { value?: string }; fill: string }) {
  return (
    <text x={x} y={y} dy={4} textAnchor="end" style={{ fontSize: 12, whiteSpace: 'pre', fill }}>
      {payload?.value}
    </text>
  )
}

/** Sized to the widest label so Recharts never wraps one onto a second line (emoji included). */
function yAxisWidthFor(labels: string[]): number {
  const context = document.createElement('canvas').getContext('2d')
  if (!context) return MIN_Y_AXIS_WIDTH
  context.font = `12px ${getComputedStyle(document.body).fontFamily}`
  const widest = Math.max(0, ...labels.map((label) => context.measureText(label).width))
  return Math.max(MIN_Y_AXIS_WIDTH, Math.ceil(widest) + 16)
}

/** The one chart primitive every distribution-shaped dashboard card renders through (genres, countries, release
 * years, rating options, IMDb bands) -- a single horizontal bar chart shared instead of separate bar/donut/treemap
 * components per card. */
export function BucketBarChart({ buckets, colorOf, height = 280, totalForPercent }: Props) {
  const theme = useTheme()
  const { primary, secondary } = theme.palette.text
  const { divider } = theme.palette
  const total = totalForPercent ?? buckets.reduce((sum, bucket) => sum + bucket.count, 0)
  const yAxisWidth = useMemo(() => yAxisWidthFor(buckets.map((bucket) => bucket.label)), [buckets])

  return (
    <Box sx={{ width: '100%', height }}>
      <ResponsiveContainer>
        <BarChart data={buckets} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }}>
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: secondary }} stroke={divider} />
          <YAxis
            type="category"
            dataKey="label"
            width={yAxisWidth}
            tick={<AxisLabel fill={primary} />}
            stroke={divider}
          />
          <Tooltip
            formatter={(value, _name, item) => {
              const count = Array.isArray(value) ? Number(value[0]) : Number(value)
              const percent = total > 0 ? Math.round((count / total) * 100) : 0
              const label = (item?.payload as Bucket | undefined)?.label ?? ''
              return [`${count} (${percent}%)`, label]
            }}
            contentStyle={{
              backgroundColor: theme.palette.background.paper,
              border: `1px solid ${divider}`,
              borderRadius: 8,
              color: primary,
            }}
            labelStyle={{ color: primary }}
            itemStyle={{ color: primary }}
            wrapperStyle={{ outline: 'none' }}
          />
          <Bar dataKey="count" radius={4} maxBarSize={28}>
            {buckets.map((bucket, index) => (
              <Cell key={bucket.label} fill={colorOf(bucket, index)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </Box>
  )
}
