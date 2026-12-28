import { Box, Tab, Tabs } from '@mui/material'
import { useEffect, useMemo } from 'react'
import { Link as RouterLink, Outlet, useLocation, useParams } from 'react-router-dom'
import { AsyncState } from '../components/AsyncState'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import { clubsApi } from '../api/clubs'
import { setLastVisitedClubId } from '../utils/lastVisitedClub'

const TABS = [
  { path: '', label: 'Meetings' },
  { path: 'series', label: 'Series' },
  { path: 'watchlist', label: 'Watchlist' },
  { path: 'ranking', label: 'Ranking' },
  { path: 'calendar', label: 'Calendar' },
  { path: 'dashboard', label: 'Dashboard' },
]

export function ClubLayout() {
  const { clubId } = useParams<{ clubId: string }>()
  const location = useLocation()
  const { data: club, loading, error, reload, silentReload } = useAsync(() => clubsApi.get(clubId!), [clubId])
  useSmartPolling(silentReload, 7500)

  useEffect(() => {
    if (clubId) setLastVisitedClubId(clubId)
  }, [clubId])


  const activeTab = useMemo(() => {
    const suffix = location.pathname.split(`/clubs/${clubId}/`)[1] ?? ''
    const segment = suffix.split('/')[0] ?? ''
    return TABS.some((tab) => tab.path === segment) ? segment : false
  }, [location.pathname, clubId])

  return (
    <Box>
      <Box sx={{ position: 'sticky', top: 0, zIndex: 2, bgcolor: 'background.default', mb: 3 }}>
        <Tabs value={activeTab} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile>
          {TABS.map((tab) => (
            <Tab
              key={tab.path}
              value={tab.path}
              label={tab.label}
              component={RouterLink}
              to={tab.path ? `/clubs/${clubId}/${tab.path}` : `/clubs/${clubId}`}
            />
          ))}
        </Tabs>
      </Box>
      <AsyncState loading={loading} error={error}>
        <Outlet context={{ club, reload, silentReload }} />
      </AsyncState>
    </Box>
  )
}
