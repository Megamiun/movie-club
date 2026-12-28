import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'

interface AsyncState<T> {
  data: T | null
  loading: boolean
  error: string | null
}

export function useAsync<T>(fn: (signal: AbortSignal) => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<AsyncState<T>>({ data: null, loading: true, error: null })
  const latestRequest = useRef(0)
  const reloadInFlight = useRef(false)
  const reloadController = useRef<AbortController | null>(null)
  const silentInFlight = useRef(false)

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(() => {
    reloadController.current?.abort()
    const controller = new AbortController()
    reloadController.current = controller
    const id = ++latestRequest.current
    reloadInFlight.current = true
    setState((s) => ({ ...s, loading: true, error: null }))
    fn(controller.signal)
      .then((data) => {
        if (id === latestRequest.current) setState({ data, loading: false, error: null })
      })
      .catch((err) => {
        if (id === latestRequest.current && !controller.signal.aborted)
          setState({
            data: null,
            loading: false,
            error: err instanceof ApiError ? err.message : 'Something went wrong',
          })
      })
      .finally(() => {
        if (id === latestRequest.current) reloadInFlight.current = false
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps, react/use-memo
  }, deps)

  /** Refetches without touching `loading`, so `AsyncState` never swaps its children for a spinner -- safe to call
   * from a background poll without disrupting scroll position or an open popover. A failed refresh is dropped
   * silently since whatever's on screen is still valid. Skipped while a load or another refresh is in flight, so a
   * slow connection doesn't stack up requests. */
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const silentReload = useCallback(() => {
    if (silentInFlight.current || reloadInFlight.current) return
    silentInFlight.current = true
    const id = latestRequest.current
    fn(new AbortController().signal)
      .then((data) => {
        if (id === latestRequest.current) setState((s) => ({ ...s, data, error: null }))
      })
      .catch(() => {})
      .finally(() => {
        silentInFlight.current = false
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps, react/use-memo
  }, deps)

  /** Patches `data` locally with no network call, for optimistic updates: mutate state immediately, fire the
   * real request separately, roll back on failure. */
  const setData = useCallback((updater: (prev: T | null) => T | null) => {
    setState((s) => ({ ...s, data: updater(s.data) }))
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => () => reloadController.current?.abort(), [])

  return { ...state, reload, silentReload, setData }
}
