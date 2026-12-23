import { useMemo, useState } from 'react'
import { Box, Paper, Stack, Typography, useTheme } from '@mui/material'
import { useColorScheme } from '@mui/material/styles'
import { ComposableMap, Geographies, Geography } from 'react-simple-maps'
import type { Bucket } from '../../api/types'
import { countryName } from '../../utils/country'
import { sequentialColor } from '../../utils/vibrantPalette'
import { CategoryDistributionCard } from './CategoryDistributionCard'
import { EmptyState } from './EmptyState'

const WORLD_ATLAS_URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json'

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

export function WorldMapCard({ buckets, emptyMessage }: { buckets: Bucket[]; emptyMessage: string }) {
  const theme = useTheme()
  const { mode } = useColorScheme()
  const resolvedMode = mode === 'dark' ? 'dark' : 'light'
  const [hovered, setHovered] = useState<{ name: string; count: number } | null>(null)

  const totalMovies = useMemo(() => buckets.reduce((sum, bucket) => sum + bucket.count, 0), [buckets])
  const maxCount = useMemo(() => Math.max(1, ...buckets.map((bucket) => bucket.count)), [buckets])

  const bucketByMapName = useMemo(() => {
    const map = new Map<string, Bucket>()
    for (const bucket of buckets) {
      const name = countryName(bucket.label)
      map.set(NAME_ALIASES[name] ?? name, bucket)
    }
    return map
  }, [buckets])

  if (buckets.length === 0) {
    return (
      <Paper variant="outlined" sx={{ p: 2, height: '100%' }}>
        <Typography variant="h6" gutterBottom>
          Countries of origin
        </Typography>
        <EmptyState message={emptyMessage} />
      </Paper>
    )
  }

  return (
    <Paper variant="outlined" sx={{ p: 2, height: '100%' }}>
      <Typography variant="h6" gutterBottom>
        Countries of origin ({buckets.length} explored · {totalMovies} movies)
      </Typography>
      <Box sx={{ height: { xs: 320, sm: 440, md: 520 }, position: 'relative', '& .rsm-geography:hover': { strokeWidth: 1.25 } }}>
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
                    style={{ fill, stroke: theme.palette.background.paper, strokeWidth: 0.5, outline: 'none' }}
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
              {hovered.name}: {hovered.count} ({totalMovies > 0 ? Math.round((hovered.count / totalMovies) * 100) : 0}%)
            </Typography>
          </Box>
        )}
      </Box>
      <Stack sx={{ mt: 2 }}>
        <CategoryDistributionCard title="Ranking" buckets={buckets} emptyMessage={emptyMessage} />
      </Stack>
    </Paper>
  )
}
