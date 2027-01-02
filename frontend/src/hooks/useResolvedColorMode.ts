import { useColorScheme } from '@mui/material/styles'

/** The mode on screen. `useColorScheme().mode` is `'system'` until the viewer picks one, so comparing it with
 * `'dark'` is wrong for anyone whose device is set to dark. */
export function useResolvedColorMode(): 'light' | 'dark' {
  return useColorScheme().colorScheme === 'dark' ? 'dark' : 'light'
}
