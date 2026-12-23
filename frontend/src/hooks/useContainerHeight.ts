import { useCallback, useRef, useState } from 'react'

/** Height counterpart of [useContainerWidth]: tracks a ref'd element's content-box height via ResizeObserver. */
export function useContainerHeight<T extends HTMLElement>() {
  const observerRef = useRef<ResizeObserver | null>(null)
  const [height, setHeight] = useState(0)

  const ref = useCallback((el: T | null) => {
    observerRef.current?.disconnect()
    observerRef.current = null
    if (!el) return

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) setHeight(entry.contentRect.height)
    })
    observer.observe(el)
    observerRef.current = observer
  }, [])

  return [ref, height] as const
}
