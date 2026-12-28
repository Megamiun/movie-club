import { Box } from '@mui/material'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** Centres its children in the space that is left, scaling them down when a long title or a short screen leaves too
 * little of it. */
export function FitBox({ gap, children }: { gap: string; children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)

  useLayoutEffect(() => {
    const frame = frameRef.current!
    const content = contentRef.current!
    // offsetHeight ignores transforms, so neither this scale nor the scene's own animations feed back into it.
    const fit = () => setScale(Math.min(1, frame.offsetHeight / Math.max(1, content.offsetHeight)))
    const observer = new ResizeObserver(fit)
    observer.observe(frame)
    observer.observe(content)
    return () => observer.disconnect()
  }, [])

  return (
    <Box
      ref={frameRef}
      data-fit-frame
      sx={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <Box
        ref={contentRef}
        style={{ transform: `scale(${scale})` }}
        sx={{ width: '100%', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap }}
      >
        {children}
      </Box>
    </Box>
  )
}
