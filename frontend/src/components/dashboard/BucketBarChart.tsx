import { Box } from '@mui/material'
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

/** The one chart primitive every distribution-shaped dashboard card renders through (genres, countries, release
 * years, quality/sentiment options, IMDb bands) -- a single horizontal bar chart, reused rather than building
 * separate bar/donut/treemap components, since the issues' own ACs accept any of those shapes. */
export function BucketBarChart({ buckets, colorOf, height = 280, totalForPercent }: Props) {
  const total = totalForPercent ?? buckets.reduce((sum, bucket) => sum + bucket.count, 0)

  return (
    <Box sx={{ width: '100%', height }}>
      <ResponsiveContainer>
        <BarChart data={buckets} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }}>
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fill: 'var(--mui-palette-text-secondary)', fontSize: 12 }}
            stroke="var(--mui-palette-divider)"
          />
          <YAxis
            type="category"
            dataKey="label"
            width={110}
            tick={{ fill: 'var(--mui-palette-text-primary)', fontSize: 12 }}
            stroke="var(--mui-palette-divider)"
          />
          <Tooltip
            formatter={(value, _name, item) => {
              const count = Array.isArray(value) ? Number(value[0]) : Number(value)
              const percent = total > 0 ? Math.round((count / total) * 100) : 0
              const label = (item?.payload as Bucket | undefined)?.label ?? ''
              return [`${count} (${percent}%)`, label]
            }}
            contentStyle={{
              backgroundColor: 'var(--mui-palette-background-paper)',
              border: '1px solid var(--mui-palette-divider)',
              borderRadius: 8,
            }}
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
