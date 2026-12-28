import { Box, Button, CircularProgress } from '@mui/material'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { cacheImage } from './imageCache'
import type { StoryScene } from './story'
import { posterAt } from './units'

/** How long to wait before offering to start without the rest. */
const PATIENCE = 6000

/** Loads every image of a story before it starts. To find them all, at the sizes the scenes ask for, it renders the scenes
 * once where nobody sees them. */
export function StoryLoader({ scenes, onReady }: { scenes: StoryScene[]; onReady: () => void }) {
  const scenesRef = useRef<HTMLDivElement>(null)
  const [urls, setUrls] = useState<string[] | null>(null)
  const [slow, setSlow] = useState(false)
  const finish = useEffectEvent(onReady)

  useLayoutEffect(() => {
    if (urls || !scenesRef.current) return
    const shown = [...scenesRef.current.querySelectorAll('img')].map((image) => image.src)
    const backdrops = scenes.flatMap((scene) => (scene.backdropUrl ? posterAt(scene.backdropUrl, 185) : []))
    setUrls([...new Set([...shown, ...backdrops])])
  }, [scenes, urls])

  useEffect(() => {
    if (!urls) return
    let cancelled = false
    Promise.all(urls.map(cacheImage)).then(() => {
      if (!cancelled) finish()
    })
    const timer = setTimeout(() => setSlow(true), PATIENCE)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [urls])

  return (
    <>
      <LoadingSpinner />
      {slow && (
        <Button
          color="inherit"
          onClick={onReady}
          sx={{ position: 'absolute', top: 'calc(50% + 40px)', left: '50%', transform: 'translateX(-50%)' }}
        >
          Start now
        </Button>
      )}
      {!urls && (
        <Box
          ref={scenesRef}
          aria-hidden
          inert
          sx={{ position: 'absolute', width: 360, height: 640, containerType: 'size', visibility: 'hidden' }}
        >
          {scenes.map((scene) => (
            <div key={scene.id}>
              {scene.content}
              {scene.details?.content}
            </div>
          ))}
        </Box>
      )}
    </>
  )
}

export function LoadingSpinner() {
  return (
    <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
      <CircularProgress color="inherit" />
    </Box>
  )
}
