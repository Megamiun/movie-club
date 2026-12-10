import { Alert, Box, Chip, Stack, Tab, Tabs, Typography } from '@mui/material'
import { useMemo } from 'react'
import { Link as RouterLink, Outlet, useLocation, useParams } from 'react-router-dom'
import { publicApi } from '../api/public'
import { AsyncState } from '../components/AsyncState'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'

const TABS = [
  { path: '', label: 'Meetings' },
  { path: 'series', label: 'Series' },
  { path: 'watchlist', label: 'Watchlist' },
  { path: 'calendar', label: 'Calendar' },
]

/** Standalone shell for the unauthenticated public view -- no `AppLayout`/nav bar, no `RequireAuth`, nothing that
 * assumes a logged-in `useAuth().member`. A club that doesn't exist, or exists but hasn't opted into public
 * visibility, 404s identically (`ClubService.requirePubliclyViewable`) -- `AsyncState` just shows that as a
 * generic error, deliberately not distinguishing the two. */
export function PublicClubLayout() {
  const { clubId } = useParams<{ clubId: string }>()
  const location = useLocation()
  const { data: club, loading, error, silentReload } = useAsync(() => publicApi.getClub(clubId!), [clubId])
  useSmartPolling(silentReload, 7500)

  const activeTab = useMemo(() => {
    const suffix = location.pathname.split(`/public/${clubId}/`)[1] ?? ''
    const segment = suffix.split('/')[0] ?? ''
    return TABS.some((tab) => tab.path === segment) ? segment : ''
  }, [location.pathname, clubId])

  return (
    <Box sx={{ maxWidth: 1100, mx: 'auto', p: { xs: 2, sm: 3 } }}>
      <AsyncState loading={loading} error={error}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
          <Typography variant="h4">{club?.name}</Typography>
          <Chip label="Public view" size="small" color="info" variant="outlined" />
        </Stack>
        <Alert severity="info" sx={{ mb: 2 }} variant="outlined">
          Read-only -- shared publicly by this club. Only members who've opted in show up here.
        </Alert>
        <Tabs value={activeTab} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile sx={{ mb: 3 }}>
          {TABS.map((tab) => (
            <Tab
              key={tab.path}
              value={tab.path}
              label={tab.label}
              component={RouterLink}
              to={tab.path ? `/public/${clubId}/${tab.path}` : `/public/${clubId}`}
            />
          ))}
        </Tabs>
        {club && <Outlet context={{ club }} />}
      </AsyncState>
    </Box>
  )
}
