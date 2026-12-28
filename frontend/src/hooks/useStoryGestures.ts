import { useEffect, useRef, useState, type PointerEvent } from 'react'

const HOLD_MS = 200
const TAP_SLOP = 12
const SWIPE_X = 45
const SWIPE_DOWN = 90

interface Actions {
  onNext: () => void
  onPrevious: () => void
  onClose: () => void
}

/** Tap right to go on, tap the left third to go back, hold to pause, swipe sideways to move, swipe down to leave. */
export function useStoryGestures({ onNext, onPrevious, onClose }: Actions) {
  const [holding, setHolding] = useState(false)
  const start = useRef<{ x: number; y: number; held: boolean } | null>(null)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const release = () => {
    window.clearTimeout(timer.current)
    setHolding(false)
    start.current = null
  }

  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!event.isPrimary || event.button !== 0) return
      if ((event.target as HTMLElement).closest('a, button')) return
      const gesture = { x: event.clientX, y: event.clientY, held: false }
      start.current = gesture
      timer.current = window.setTimeout(() => {
        gesture.held = true
        setHolding(true)
      }, HOLD_MS)
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const gesture = start.current
      release()
      if (!gesture) return
      const dx = event.clientX - gesture.x
      const dy = event.clientY - gesture.y
      if (dy > SWIPE_DOWN && dy > Math.abs(dx)) onClose()
      else if (Math.abs(dx) > SWIPE_X && Math.abs(dx) > Math.abs(dy)) (dx < 0 ? onNext : onPrevious)()
      else if (!gesture.held && Math.hypot(dx, dy) < TAP_SLOP) {
        const stage = event.currentTarget.getBoundingClientRect()
        if (event.clientX - stage.left < stage.width / 3) onPrevious()
        else onNext()
      }
    },
    onPointerCancel: release,
    onPointerLeave: release,
  }

  return { holding, handlers }
}
