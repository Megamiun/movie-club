import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../api/client'

interface AsyncState<T> {
  data: T | null
  loading: boolean
  error: string | null
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<AsyncState<T>>({ data: null, loading: true, error: null })

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }))
    fn()
      .then((data) => setState({ data, loading: false, error: null }))
      .catch((err) =>
        setState({ data: null, loading: false, error: err instanceof ApiError ? err.message : 'Something went wrong' }),
      )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  /** Refetches without touching `loading`, so `AsyncState` never swaps its children for a spinner -- safe to call
   * from a background poll without disrupting scroll position or an open popover. A failed refresh is dropped
   * silently since whatever's on screen is still valid. */
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const silentReload = useCallback(() => {
    fn()
      .then((data) => setState((s) => ({ ...s, data, error: null })))
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  /** Patches `data` locally with no network call, for optimistic updates: mutate state immediately, fire the
   * real request separately, roll back on failure. */
  const setData = useCallback((updater: (prev: T | null) => T | null) => {
    setState((s) => ({ ...s, data: updater(s.data) }))
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  return { ...state, reload, silentReload, setData }
}
