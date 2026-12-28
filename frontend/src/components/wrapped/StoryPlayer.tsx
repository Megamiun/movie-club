import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import CloseIcon from '@mui/icons-material/Close'
import FullscreenIcon from '@mui/icons-material/Fullscreen'
import IosShareIcon from '@mui/icons-material/IosShare'
import PauseIcon from '@mui/icons-material/Pause'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import { Alert, Box, CircularProgress, IconButton, Snackbar } from '@mui/material'
import { keyframes } from '@mui/material/styles'
import { AnimatePresence, MotionConfig, useReducedMotion, type TargetAndTransition } from 'motion/react'
import { useCallback, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { useStoryGestures } from '../../hooks/useStoryGestures'
import { shareImage } from '../../utils/shareImage'
import { Backdrop } from './Backdrop'
import { MotionBox } from './MotionBox'
import { SceneDetails } from './SceneDetails'
import { renderShareCard } from './renderShareCard'
import type { SceneEntrance, StoryScene } from './story'

/** Below this the story is the whole screen. Above it, a 9:16 stage with controls around it. */
const STAGE_QUERY = '@media (min-width: 701px), (min-aspect-ratio: 3/4)'
const PANEL_QUERY = '@media (min-width: 1100px) and (min-height: 600px)'

const fill = keyframes`
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
`

const ENTRANCES: Record<SceneEntrance, { from: TargetAndTransition; to: TargetAndTransition }> = {
  fade: { from: { opacity: 0 }, to: { opacity: 1 } },
  iris: { from: { clipPath: 'circle(0% at 50% 50%)' }, to: { clipPath: 'circle(75% at 50% 50%)' } },
  curtain: { from: { clipPath: 'inset(0% 50% 0% 50%)' }, to: { clipPath: 'inset(0% 0% 0% 0%)' } },
  wipe: { from: { clipPath: 'inset(0% 0% 0% 100%)' }, to: { clipPath: 'inset(0% 0% 0% 0%)' } },
  rise: { from: { y: '100%' }, to: { y: '0%' } },
  zoom: { from: { opacity: 0, scale: 1.3 }, to: { opacity: 1, scale: 1 } },
}

/** Both sides give way equally, so the stage stays in the middle. */
const asideSx = {
  display: 'none',
  position: 'relative',
  width: 360,
  minWidth: 0,
  [PANEL_QUERY]: { display: 'block' },
}

const controlSx = { color: 'inherit', '& svg': { filter: 'drop-shadow(0 1px 3px rgba(0, 0, 0, 0.6))' } }

interface Props {
  /** A new one starts over from the first scene, with everything around the stage left as it is. */
  storyId: string
  scenes: StoryScene[]
  /** The only scene is a stand-in for a story that isn't ready. */
  loading?: boolean
  label: string
  footer: string
  /** Desktop only, beside the stage: the member switcher. */
  aside?: ReactNode
  onClose: () => void
}

export function StoryPlayer({ storyId, scenes, loading = false, label, footer, aside, onClose }: Props) {
  const reducedMotion = useReducedMotion() ?? false
  const rootRef = useRef<HTMLDivElement>(null)
  // `step` only ever grows, so the incoming scene always lands on top, going back included.
  const [{ index, step }, setPosition] = useState({ index: 0, step: 0 })
  const [paused, setPaused] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shownId, setShownId] = useState(storyId)
  if (shownId !== storyId) {
    setShownId(storyId)
    setPosition({ index: 0, step: step + 1 })
    setPaused(false)
  }
  // The render that notices a new story still has the old index.
  const scene = scenes[index] ?? scenes[0]
  const entrance = ENTRANCES[reducedMotion ? 'fade' : scene.entrance]

  const move = useCallback(
    (by: 1 | -1) =>
      setPosition((prev) => {
        const target = prev.index + by
        return target < 0 || target >= scenes.length ? prev : { index: target, step: prev.step + 1 }
      }),
    [scenes.length],
  )
  const next = useCallback(() => move(1), [move])
  const previous = useCallback(() => move(-1), [move])
  const { holding, handlers } = useStoryGestures({ onNext: next, onPrevious: previous, onClose })
  const stopped = paused || holding || hidden || sharing || reading

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'ArrowRight') next()
    else if (event.key === 'ArrowLeft') previous()
    else if (event.key === 'Escape' && !document.fullscreenElement) onClose()
    else if (event.key === ' ' && !(event.target as HTMLElement).closest('a, button')) {
      event.preventDefault()
      setPaused((p) => !p)
    }
  })

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => onKeyDown(event)
    const handleVisibility = () => setHidden(document.hidden)
    window.addEventListener('keydown', handleKey)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.removeEventListener('keydown', handleKey)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  const handleShare = async () => {
    if (!scene.share) return
    setSharing(true)
    setError(null)
    try {
      await shareImage(await renderShareCard(scene.share, scene.colors), `${label}-${scene.id}`, label)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong generating the image')
    } finally {
      setSharing(false)
    }
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else rootRef.current?.requestFullscreen().catch(() => setError('Full screen is not available here'))
  }

  return (
    <MotionConfig reducedMotion="user">
      <Box
        ref={rootRef}
        role="region"
        aria-label={label}
        sx={{
          position: 'fixed',
          inset: 0,
          height: '100dvh',
          zIndex: 'modal',
          color: '#fff',
          bgcolor: '#0c0a14',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 2,
          [PANEL_QUERY]: { px: 2 },
        }}
      >
        <Box
          sx={{ display: 'none', [STAGE_QUERY]: { display: 'block' }, position: 'absolute', inset: 0, opacity: 0.55 }}
        >
          <Backdrop key={scene.id} colors={scene.colors} posterUrl={scene.backdropUrl} />
        </Box>

        {aside && <Box sx={asideSx}>{aside}</Box>}
        <SideButton label="Previous" disabled={index === 0} onClick={previous}>
          <ChevronLeftIcon fontSize="large" />
        </SideButton>

        <Box
          {...handlers}
          onContextMenu={(event) => event.preventDefault()}
          sx={{
            position: 'relative',
            width: '100%',
            height: '100%',
            flexShrink: 0,
            overflow: 'hidden',
            containerType: 'size',
            touchAction: 'none',
            userSelect: 'none',
            WebkitUserSelect: 'none',
            WebkitTouchCallout: 'none',
            [STAGE_QUERY]: {
              height: 'min(calc(100dvh - 32px), 1200px)',
              width: 'auto',
              aspectRatio: '9 / 16',
              borderRadius: 4,
              boxShadow: '0 30px 90px rgba(0, 0, 0, 0.6)',
            },
            // On a narrow window the stage shrinks before the panels get too thin to read.
            [PANEL_QUERY]: { height: 'min(calc(100dvh - 32px), 1200px, calc((100vw - 730px) * 16 / 9))' },
          }}
        >
          <Box sx={{ position: 'absolute', inset: 0, isolation: 'isolate' }}>
            <AnimatePresence>
              <MotionBox
                // Without the story's id, a new opening would take over an old one that is still fading out.
                key={`${storyId}-${scene.id}`}
                // Not `initial={false}` on AnimatePresence: that would also skip the animations inside the first scene.
                initial={step === 0 ? false : entrance.from}
                animate={entrance.to}
                exit={{ opacity: 0.999 }}
                transition={{ duration: reducedMotion ? 0.3 : 0.7, ease: [0.65, 0, 0.35, 1] }}
                style={{ zIndex: step }}
                sx={{ position: 'absolute', inset: 0, overflow: 'hidden' }}
              >
                <Backdrop colors={scene.colors} posterUrl={scene.backdropUrl} />
                {scene.content}
              </MotionBox>
            </AnimatePresence>
          </Box>

          <Box
            sx={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              pt: 'calc(env(safe-area-inset-top) + 10px)',
              px: 1.25,
            }}
          >
            <Box sx={{ display: 'flex', gap: '3px', minHeight: 3 }} aria-hidden>
              {(loading ? [] : scenes).map((item, itemIndex) => (
                <Box
                  key={item.id}
                  sx={{ flex: 1, height: 3, borderRadius: 2, bgcolor: 'rgba(255, 255, 255, 0.3)', overflow: 'hidden' }}
                >
                  {itemIndex === index && item.duration !== null && !reducedMotion ? (
                    <Box
                      onAnimationEnd={next}
                      sx={{
                        height: '100%',
                        bgcolor: '#fff',
                        transformOrigin: 'left',
                        animation: `${fill} ${item.duration}ms linear forwards`,
                        animationPlayState: stopped ? 'paused' : 'running',
                      }}
                    />
                  ) : (
                    itemIndex <= index && <Box sx={{ height: '100%', bgcolor: '#fff' }} />
                  )}
                </Box>
              ))}
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', mt: 0.5 }}>
              <Box
                sx={{
                  flex: 1,
                  pl: 0.5,
                  fontSize: 13,
                  fontWeight: 600,
                  opacity: 0.85,
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                  '@container (max-width: 300px)': { visibility: 'hidden' },
                }}
              >
                {!scene.ownsTopBar && footer}
              </Box>
              {!reducedMotion && !loading && (
                <IconButton onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Play' : 'Pause'} sx={controlSx}>
                  {paused ? <PlayArrowIcon fontSize="small" /> : <PauseIcon fontSize="small" />}
                </IconButton>
              )}
              {scene.share && (
                <IconButton onClick={handleShare} disabled={sharing} aria-label="Share this slide" sx={controlSx}>
                  {sharing ? <CircularProgress size={18} color="inherit" /> : <IosShareIcon fontSize="small" />}
                </IconButton>
              )}
              <IconButton
                onClick={toggleFullscreen}
                aria-label="Toggle full screen"
                sx={{ ...controlSx, display: 'none', [PANEL_QUERY]: { display: 'inline-flex' } }}
              >
                <FullscreenIcon fontSize="small" />
              </IconButton>
              <IconButton onClick={onClose} aria-label="Close" sx={controlSx}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </Box>
          </Box>
          <Box
            role="status"
            sx={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)' }}
          >
            {loading
              ? 'Loading'
              : `${index + 1} of ${scenes.length}${scene.share ? `: ${scene.share.kicker} ${scene.share.headline ?? ''}. ${scene.share.summary}` : ''}`}
          </Box>
        </Box>

        <SideButton label="Next" disabled={index === scenes.length - 1} onClick={next}>
          <ChevronRightIcon fontSize="large" />
        </SideButton>
        {aside && (
          <Box sx={asideSx} onPointerEnter={() => setReading(true)} onPointerLeave={() => setReading(false)}>
            {scene.details && <SceneDetails key={scene.id} {...scene.details} />}
          </Box>
        )}

        <Snackbar open={error !== null} autoHideDuration={5000} onClose={() => setError(null)}>
          <Alert severity="error" onClose={() => setError(null)}>
            {error}
          </Alert>
        </Snackbar>
      </Box>
    </MotionConfig>
  )
}

function SideButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <IconButton
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      sx={{
        // Phones move by touch; the button stays reachable for screen readers and keyboards.
        position: 'absolute',
        width: '1px',
        height: '1px',
        p: 0,
        overflow: 'hidden',
        clipPath: 'inset(50%)',
        color: '#fff',
        '&.Mui-disabled': { color: 'rgba(255, 255, 255, 0.25)' },
        [STAGE_QUERY]: {
          position: 'relative',
          width: 56,
          height: 56,
          clipPath: 'none',
          bgcolor: 'rgba(255, 255, 255, 0.1)',
        },
      }}
    >
      {children}
    </IconButton>
  )
}
