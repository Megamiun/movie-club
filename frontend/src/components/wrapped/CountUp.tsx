import { animate, useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'

export function CountUp({
  to,
  from = 0,
  delay = 0,
  duration = 1.4,
  ease = 'easeOut',
}: {
  to: number
  from?: number
  delay?: number
  duration?: number
  ease?: 'easeOut' | 'linear'
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    if (reducedMotion) return
    const controls = animate(from, to, {
      delay,
      duration,
      ease,
      onUpdate: (value) => {
        if (ref.current) ref.current.textContent = String(Math.round(value))
      },
    })
    return () => controls.stop()
  }, [from, to, delay, duration, ease, reducedMotion])

  return (
    <span style={{ fontVariantNumeric: 'tabular-nums' }}>
      <span ref={ref} aria-hidden>
        {reducedMotion ? to : from}
      </span>
      <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}>
        {to}
      </span>
    </span>
  )
}
