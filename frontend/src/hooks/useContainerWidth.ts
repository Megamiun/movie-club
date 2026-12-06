import { useCallback, useRef, useState } from 'react'

/** Tracks a ref'd element's content-box width via ResizeObserver, reacting to viewport/sidebar changes. A
 * callback ref rather than an object ref + mount-effect: the tracked element is typically rendered only once
 * async data arrives, so an effect with `[]` deps would find `ref.current` still null when it runs. */
export function useContainerWidth<T extends HTMLElement>() {
  const observerRef = useRef<ResizeObserver | null>(null)
  const [width, setWidth] = useState(0)

  const ref = useCallback((el: T | null) => {
    observerRef.current?.disconnect()
    observerRef.current = null
    if (!el) return

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) setWidth(entry.contentRect.width)
    })
    observer.observe(el)
    observerRef.current = observer
  }, [])

  return [ref, width] as const
}
