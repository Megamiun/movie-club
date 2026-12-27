import { useMemo, useState } from 'react'
import { Box, Paper, Stack, Typography, useTheme } from '@mui/material'
import { useColorScheme } from '@mui/material/styles'
import { ComposableMap, Geographies, Geography } from 'react-simple-maps'
import type { Bucket } from '../../api/types'
import { useContainerHeight } from '../../hooks/useContainerHeight'
import { countryFlag, countryName } from '../../utils/country'
import { mergeChooserCounts, rankBuckets } from '../../utils/chooserCounts'
import { sequentialColor } from '../../utils/vibrantPalette'
import type { ChooserSeries } from './BucketBarChart'
import { EmptyState } from './EmptyState'

const WORLD_ATLAS_URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json'

/** Fixed height of one country-list row, so the row budget below maps exactly onto the map's height. */
const LIST_ROW_HEIGHT = 28
/** Row budget before the map has been measured. */
const FALLBACK_LIST_ROWS = 10

/** A handful of common mismatches between `Intl.DisplayNames`' English country names (what `countryName` already
 * gives the rest of the app) and the names the world-atlas topojson uses -- everything else matches by exact name. */
const NAME_ALIASES: Record<string, string> = {
  'United States': 'United States of America',
  Russia: 'Russia',
  'South Korea': 'South Korea',
  'North Korea': 'North Korea',
  Czechia: 'Czechia',
  'United Kingdom': 'United Kingdom',
  Congo: 'Dem. Rep. Congo',
  Tanzania: 'Tanzania',
  'Hong Kong SAR China': 'Hong Kong',
}

export function WorldMapCard({
  buckets,
  emptyMessage,
  selectedChooser,
}: {
  buckets: Bucket[]
  emptyMessage: string
  selectedChooser?: ChooserSeries
}) {
  const theme = useTheme()
  const { mode } = useColorScheme()
  const resolvedMode = mode === 'dark' ? 'dark' : 'light'
  const [hovered, setHovered] = useState<{ name: string; count: number } | null>(null)

  const totalMovies = useMemo(() => buckets.reduce((sum, bucket) => sum + bucket.count, 0), [buckets])
  const maxCount = useMemo(() => Math.max(1, ...buckets.map((bucket) => bucket.count)), [buckets])
  const [mapRef, mapHeight] = useContainerHeight<HTMLDivElement>()
  const listRows = mapHeight > 0 ? Math.max(1, Math.floor(mapHeight / LIST_ROW_HEIGHT)) : FALLBACK_LIST_ROWS

  const ranked = useMemo(() => {
    const sorted = rankBuckets(buckets, selectedChooser?.memberId)
    const overflow = sorted.length > listRows
    const shown = overflow ? sorted.slice(0, listRows - 1) : sorted
    const rows = shown.map((bucket) => ({
      key: bucket.label,
      flag: countryFlag(bucket.label),
      name: countryName(bucket.label),
      count: bucket.count,
      chooserCounts: bucket.chooserCounts,
    }))
    if (!overflow) return rows
    const rest = sorted.slice(listRows - 1)
    return [
      ...rows,
      {
        key: 'other',
        flag: '🌍',
        name: `Other (${rest.length})`,
        count: rest.reduce((sum, bucket) => sum + bucket.count, 0),
        chooserCounts: mergeChooserCounts(rest.map((bucket) => bucket.chooserCounts)),
      },
    ]
  }, [buckets, listRows, selectedChooser])

  const bucketByMapName = useMemo(() => {
    const map = new Map<string, Bucket>()
    for (const bucket of buckets) {
      const name = countryName(bucket.label)
      map.set(NAME_ALIASES[name] ?? name, bucket)
    }
    return map
  }, [buckets])

  return (
    <Paper variant="outlined" sx={{ p: 2, height: '100%' }}>
      <Typography variant="h6" gutterBottom>
        Countries of origin ({buckets.length} explored · {totalMovies} movies)
      </Typography>
      {buckets.length === 0 && <EmptyState message={emptyMessage} />}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mt: 2 }}>
        <Box
          ref={mapRef}
          sx={{
            order: { xs: 1, md: 2 },
            flex: { md: 1 },
            minWidth: 0,
            height: { xs: 320, sm: 440, md: 520 },
            position: 'relative',
            '& .rsm-geography:hover': { strokeWidth: 1.25 },
          }}
        >
          <ComposableMap projectionConfig={{ scale: 160 }} style={{ width: '100%', height: '100%' }}>
            <Geographies geography={WORLD_ATLAS_URL}>
              {({ geographies }) =>
                geographies.map((geo) => {
                  const geoName = (geo.properties?.name as string | undefined) ?? ''
                  const bucket = bucketByMapName.get(geoName)
                  const fill = bucket
                    ? sequentialColor(bucket.count / maxCount, resolvedMode)
                    : resolvedMode === 'dark'
                      ? theme.palette.grey[800]
                      : theme.palette.grey[300]
                  return (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      onMouseEnter={() => bucket && setHovered({ name: geoName, count: bucket.count })}
                      onMouseLeave={() => setHovered(null)}
                      style={{
                        fill,
                        stroke: theme.palette.background.paper,
                        strokeWidth: 0.5,
                        outline: 'none',
                      }}
                    />
                  )
                })
              }
            </Geographies>
          </ComposableMap>
          {hovered && (
            <Box
              sx={{
                position: 'absolute',
                top: 8,
                left: 8,
                bgcolor: 'background.paper',
                border: 1,
                borderColor: 'divider',
                borderRadius: 1,
                px: 1.5,
                py: 0.5,
              }}
            >
              <Typography variant="body2">
                {hovered.name}: {hovered.count} ({totalMovies > 0 ? Math.round((hovered.count / totalMovies) * 100) : 0}
                %)
              </Typography>
            </Box>
          )}
        </Box>
        <Stack
          component="ul"
          sx={{
            order: { xs: 2, md: 1 },
            width: { md: 300 },
            flexShrink: 0,
            p: 0,
            listStyle: 'none',
          }}
        >
          {ranked.map((row) => (
            <Box
              key={row.key}
              component="li"
              sx={{ display: 'flex', alignItems: 'center', gap: 1, height: LIST_ROW_HEIGHT }}
            >
              <Box component="span" aria-hidden sx={{ width: 24, textAlign: 'center' }}>
                {row.flag}
              </Box>
              <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }}>
                {row.name}
              </Typography>
              <Typography variant="body2" sx={{ width: 64, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                {selectedChooser
                  ? `${row.chooserCounts.find((c) => c.memberId === selectedChooser.memberId)?.count ?? 0}/${row.count}`
                  : row.count}
              </Typography>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{
                  width: 48,
                  textAlign: 'right',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {totalMovies > 0 ? Math.round((row.count / totalMovies) * 100) : 0}%
              </Typography>
            </Box>
          ))}
        </Stack>
      </Stack>
    </Paper>
  )
}
