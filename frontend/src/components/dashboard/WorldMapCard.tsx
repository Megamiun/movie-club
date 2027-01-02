import { useMemo, useState } from 'react'
import { Box, Paper, Stack, Typography, useTheme } from '@mui/material'
import { useResolvedColorMode } from '../../hooks/useResolvedColorMode'
import { ComposableMap, Geographies, Geography } from 'react-simple-maps'
import type { Bucket } from '../../api/types'
import { useContainerHeight } from '../../hooks/useContainerHeight'
import { countryFlag, countryName } from '../../utils/country'
import { countFor, mergeChooserCounts, rankBuckets } from '../../utils/chooserCounts'
import { sequentialColor } from '../../utils/vibrantPalette'
import type { ChooserSeries } from './BucketBarChart'
import { EmptyState } from './EmptyState'

const WORLD_ATLAS_URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json'

/** Fixed height of one country-list row, so the row budget below maps exactly onto the map's height. */
const LIST_ROW_HEIGHT = 28
/** Row budget when the map is short (stacked above the list) or not measured yet. */
const MIN_LIST_ROWS = 10
/** The world at `MAP_SCALE`, without the empty bands of the library's default 800x600. */
const MAP_WIDTH = 870
const MAP_HEIGHT = 430
const MAP_SCALE = 160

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
  const resolvedMode = useResolvedColorMode()
  const [hovered, setHovered] = useState<{ name: string; count: number } | null>(null)

  const chooserId = selectedChooser?.memberId
  const explored = buckets.filter((bucket) => countFor(bucket, chooserId) > 0).length
  // A co-production is in several buckets, so their counts add up to more than the number of movies.
  const totalMovies = useMemo(() => {
    const movies = buckets.flatMap((bucket) => bucket.movies)
    const counted = chooserId === undefined ? movies : movies.filter((movie) => movie.chosenById === chooserId)
    return new Set(counted.map((movie) => movie.movieId)).size
  }, [buckets, chooserId])
  const percentOf = (count: number) => (totalMovies > 0 ? Math.round((count / totalMovies) * 100) : 0)
  const maxCount = Math.max(1, ...buckets.map((bucket) => countFor(bucket, chooserId)))
  const [mapRef, mapHeight] = useContainerHeight<HTMLDivElement>()
  const listRows = Math.max(MIN_LIST_ROWS, Math.floor(mapHeight / LIST_ROW_HEIGHT))

  const ranked = useMemo(() => {
    const sorted = rankBuckets(buckets, chooserId)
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
  }, [buckets, listRows, chooserId])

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
        Countries of origin ({explored} explored · {totalMovies} movies)
      </Typography>
      {buckets.length === 0 && <EmptyState message={emptyMessage} />}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mt: 2 }}>
        <Box
          ref={mapRef}
          sx={{
            order: { xs: 1, md: 2 },
            flex: { md: 1 },
            minWidth: 0,
            height: { md: 520 },
            aspectRatio: { xs: `${MAP_WIDTH} / ${MAP_HEIGHT}`, md: 'auto' },
            position: 'relative',
            '& .rsm-geography:hover': { strokeWidth: 1.25 },
          }}
        >
          <ComposableMap
            width={MAP_WIDTH}
            height={MAP_HEIGHT}
            projectionConfig={{ scale: MAP_SCALE }}
            style={{ width: '100%', height: '100%' }}
          >
            <Geographies geography={WORLD_ATLAS_URL}>
              {({ geographies }) =>
                geographies.map((geo) => {
                  const geoName = (geo.properties?.name as string | undefined) ?? ''
                  const bucket = bucketByMapName.get(geoName)
                  const count = bucket ? countFor(bucket, chooserId) : 0
                  const fill =
                    count > 0
                      ? sequentialColor(count / maxCount, resolvedMode)
                      : resolvedMode === 'dark'
                        ? theme.palette.grey[800]
                        : theme.palette.grey[300]
                  return (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      onMouseEnter={() => count > 0 && setHovered({ name: geoName, count })}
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
                {hovered.name}: {hovered.count} ({percentOf(hovered.count)}%)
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
                {selectedChooser ? `${countFor(row, chooserId)}/${row.count}` : row.count}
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
                {percentOf(countFor(row, chooserId))}%
              </Typography>
            </Box>
          ))}
        </Stack>
      </Stack>
    </Paper>
  )
}
