import { useEffect, useRef } from 'react'

/** Invokes [onPoll] every [intervalMs] (default 7.5s), pausing while the tab is hidden and firing immediately
 * on return. */
export function useSmartPolling(onPoll: () => void, intervalMs: number = 7500) {
  const savedOnPoll = useRef(onPoll)

  useEffect(() => {
    savedOnPoll.current = onPoll
  }, [onPoll])

  useEffect(() => {
    let timerId: ReturnType<typeof setInterval> | null = null

    const startTimer = () => {
      if (timerId === null) {
        timerId = setInterval(() => {
          if (!document.hidden) {
            savedOnPoll.current()
          }
        }, intervalMs)
      }
    }

    const stopTimer = () => {
      if (timerId !== null) {
        clearInterval(timerId)
        timerId = null
      }
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopTimer()
      } else {
        savedOnPoll.current()
        startTimer()
      }
    }

    if (!document.hidden) {
      startTimer()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      stopTimer()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [intervalMs])
}
