import { Box } from '@mui/material'
import { keyframes } from '@mui/material/styles'
import { useContainerHeight } from '../../../hooks/useContainerHeight'
import { useContainerWidth } from '../../../hooks/useContainerWidth'
import { WALL_YEAR, wallHeader, wallRows } from '../posterGrid'
import { Reveal } from '../Reveal'
import type { Story } from '../story'
import { DISPLAY_FONT, posterAt } from '../units'

const START = 0.7
const POUR = 3.5
/** On a stage narrower than this, the player's buttons reach the centre, so the year goes under them. */
const NARROW = 300
const BUTTONS_HEIGHT = 46

const appear = keyframes`
  from { transform: scale(0.4); opacity: 0; }
  to { transform: none; opacity: 1; }
`

/** Every film of the year in the order they were watched, edge to edge, with nothing on top of them. */
export function WallScene({ story }: { story: Story }) {
  const { posterUrls } = story.stats
  const [widthRef, width] = useContainerWidth<HTMLDivElement>()
  const [heightRef, height] = useContainerHeight<HTMLDivElement>()
  const posters = posterUrls.map((url, index) => ({ url, index }))
  const yearSize = (WALL_YEAR * Math.min(width, height * 0.5625)) / 100
  const buttons = width < NARROW ? BUTTONS_HEIGHT : 0
  const space = height - buttons - wallHeader(yearSize)
  const rows = width > 0 && height > 0 ? wallRows(posters, space / width).rows : []

  return (
    <Box ref={widthRef} sx={{ position: 'absolute', inset: 0, pt: 'env(safe-area-inset-top)' }}>
      <Box ref={heightRef} sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        <Box style={{ paddingTop: buttons }} sx={{ flex: 1, minHeight: 0, display: 'grid', placeItems: 'center' }}>
          <Reveal delay={0.2} sx={{ fontFamily: DISPLAY_FONT }}>
            <Box style={{ fontSize: yearSize }} sx={{ lineHeight: 1 }}>
              {story.year}
            </Box>
          </Reveal>
        </Box>
        {rows.map((row) => (
          <Box key={row.items[0].index} style={{ height: row.height * width }} sx={{ display: 'flex', flexShrink: 0 }}>
            {row.items.map(({ url, index }) => (
              <Box
                key={index}
                component="img"
                src={posterAt(url, 185)}
                alt=""
                draggable={false}
                style={{ animationDelay: `${START + (index / posterUrls.length) * POUR}s` }}
                sx={{
                  display: 'block',
                  flex: 1,
                  minWidth: 0,
                  height: '100%',
                  objectFit: 'cover',
                  animation: `${appear} 0.35s ease-out both`,
                  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
                }}
              />
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  )
}
