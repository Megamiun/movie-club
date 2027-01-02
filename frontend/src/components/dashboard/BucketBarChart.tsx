import { Box, useTheme } from '@mui/material'
import { useMemo } from 'react'
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Bucket } from '../../api/types'
import { countFor } from '../../utils/chooserCounts'

export interface ChooserSeries {
  memberId: string
  name: string
  color: string | null
}

interface Props {
  buckets: Bucket[]
  /** `bucket.count` is the value the bar shows, so the chosen member's when `selectedChooser` is set. */
  colorOf: (bucket: Bucket, index: number) => string
  height?: number
  /** When set, bars show only movies this member chose, labelled `{theirs}/{total}`. */
  selectedChooser?: ChooserSeries
  /** Tooltip shows `{value}/{sum of all buckets}` -- for member-filtered rating cards, where the bucket values are the member's own. */
  showRatio?: boolean
}

const MIN_Y_AXIS_WIDTH = 48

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
export function BucketBarChart({ buckets, colorOf, height = 280, selectedChooser, showRatio = false }: Props) {
  const theme = useTheme()
  const { primary, secondary } = theme.palette.text
  const { divider } = theme.palette
  const bucketsTotal = buckets.reduce((sum, bucket) => sum + bucket.count, 0)
  const yAxisWidth = useMemo(() => yAxisWidthFor(buckets.map((bucket) => bucket.label)), [buckets])
  const chartData = useMemo(
    () =>
      selectedChooser
        ? buckets.map((bucket) => {
            const chosen = countFor(bucket, selectedChooser.memberId)
            return { ...bucket, count: chosen, valueLabel: `${chosen}/${bucket.count}` }
          })
        : buckets.map((bucket) => ({ ...bucket, valueLabel: String(bucket.count) })),
    [buckets, selectedChooser],
  )

  return (
    <Box sx={{ width: '100%', height }}>
      <ResponsiveContainer>
        <BarChart
          data={chartData}
          layout="vertical"
          margin={{ top: 4, right: selectedChooser ? 52 : 32, bottom: 4, left: 8 }}
        >
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: secondary }} stroke={divider} />
          <YAxis
            type="category"
            dataKey="label"
            width={yAxisWidth}
            interval={0}
            tick={<AxisLabel fill={primary} />}
            stroke={divider}
          />
          <Tooltip
            formatter={(value, _name, item) => {
              const payload = item?.payload as (Bucket & { valueLabel: string }) | undefined
              const label = payload?.label ?? ''
              if (selectedChooser) return [payload?.valueLabel ?? '', label]
              const count = Array.isArray(value) ? value[0] : value
              return [showRatio ? `${count}/${bucketsTotal}` : count, label]
            }}
            contentStyle={{
              backgroundColor: theme.palette.background.paper,
              border: `1px solid ${divider}`,
              borderRadius: 8,
              color: primary,
            }}
            labelStyle={{ display: 'none' }}
            separator=": "
            itemStyle={{ color: primary }}
            wrapperStyle={{ outline: 'none' }}
          />
          <Bar dataKey="count" radius={4} maxBarSize={28}>
            {chartData.map((bucket, index) => (
              <Cell key={bucket.label} fill={colorOf(bucket, index)} />
            ))}
            <LabelList dataKey="valueLabel" position="right" style={{ fontSize: 12, fill: secondary }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </Box>
  )
}
