import { Box } from '@mui/material'
import { keyframes } from '@mui/material/styles'
import { useMemo } from 'react'
import { useContainerHeight } from '../../../hooks/useContainerHeight'
import { useContainerWidth } from '../../../hooks/useContainerWidth'
import { layoutWall } from '../movieWall'
import { Reveal } from '../Reveal'
import type { Story } from '../story'
import { DISPLAY_FONT, posterAt, posterWidthFor } from '../units'
import { CUT_AT_TOP } from '../wallGrid'

const START = 0.7
const POUR = 3.5
/** The height of the player's bar, which no poster may go under. */
const BAR_HEIGHT = 54
/** The empty strip above the posters, for a width of 1. */
const STRIP = { least: 160 / 1080, min: 180 / 1080, max: 260 / 1080 }

const appear = keyframes`
  from { transform: scale(0.4); opacity: 0; }
  to { transform: none; opacity: 1; }
`

/** Every film of the year in the order they were watched, around the year, with nothing on top of them. */
export function WallScene({ story }: { story: Story }) {
  const { posterUrls } = story
  const year = String(story.year)
  const [widthRef, measuredWidth] = useContainerWidth<HTMLDivElement>()
  const [heightRef, measuredHeight] = useContainerHeight<HTMLDivElement>()
  // `StoryLoader` collects the images before anything is measured.
  const width = measuredWidth || 360
  const height = measuredHeight || 640
  const wall = useMemo(() => {
    const bar = BAR_HEIGHT / width
    const strip = {
      least: Math.max(bar, STRIP.least),
      min: Math.max(bar, STRIP.min),
      max: Math.max(bar, STRIP.max),
    }
    return layoutWall(year, posterUrls.length, height / width, strip)
  }, [year, posterUrls.length, height, width])

  return (
    <Box ref={widthRef} sx={{ position: 'absolute', inset: 0, pt: 'env(safe-area-inset-top)' }}>
      <Box ref={heightRef} sx={{ position: 'relative', height: '100%' }}>
        {wall.year.lines.map(({ text, center, middle }) => (
          <Box
            key={`${center} ${middle}`}
            style={{
              left: (center - 0.5) * width,
              top: (middle - wall.year.size / 2) * width,
              fontSize: wall.year.size * width,
            }}
            sx={{ position: 'absolute', width: '100%', textAlign: 'center', lineHeight: 1 }}
          >
            <Reveal delay={0.2} sx={{ fontFamily: DISPLAY_FONT }}>
              {text}
            </Reveal>
          </Box>
        ))}
        {wall.posters.map((poster, index) => {
          // Whole pixels, so that no seams show between posters.
          const left = Math.round(poster.left * width)
          const start = Math.round(poster.top * width)
          return (
            <Box
              key={index}
              component="img"
              src={posterAt(posterUrls[index], posterWidthFor(poster.right - poster.left))}
              alt=""
              draggable={false}
              style={{
                left,
                top: start,
                width: Math.round(poster.right * width) - left,
                height: Math.round(poster.bottom * width) - start,
                borderRadius: wall.radius * width,
                animationDelay: `${START + (index / posterUrls.length) * POUR}s`,
              }}
              sx={{
                position: 'absolute',
                objectFit: 'cover',
                objectPosition: `center ${CUT_AT_TOP * 100}%`,
                animation: `${appear} 0.35s ease-out both`,
                '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
              }}
            />
          )
        })}
      </Box>
    </Box>
  )
}
