import { Box, Tab, Tabs, Typography } from '@mui/material'
import { useEffect, useMemo } from 'react'
import { Link as RouterLink, Outlet, useLocation, useParams } from 'react-router-dom'
import { AsyncState } from '../components/AsyncState'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import { clubsApi } from '../api/clubs'
import { useAuth } from '../auth/AuthContext'
import { setLastVisitedClubId } from '../utils/lastVisitedClub'

const TABS = [
  { path: '', label: 'Meetings', memberOnly: false },
  { path: 'series', label: 'Series', memberOnly: false },
  { path: 'watchlist', label: 'Watchlist', memberOnly: false },
  { path: 'calendar', label: 'Calendar', memberOnly: false },
  { path: 'dashboard', label: 'Dashboard', memberOnly: false },
  { path: 'overview', label: 'Overview', memberOnly: true },
]

export function ClubLayout() {
  const { clubId } = useParams<{ clubId: string }>()
  const location = useLocation()
  const { member } = useAuth()
  const { data: club, loading, error, reload, silentReload } = useAsync(() => clubsApi.get(clubId!), [clubId])
  useSmartPolling(silentReload, 7500)

  useEffect(() => {
    if (clubId) setLastVisitedClubId(clubId)
  }, [clubId])

  const visibleTabs = useMemo(() => TABS.filter((tab) => !tab.memberOnly || member), [member])

  const activeTab = useMemo(() => {
    const suffix = location.pathname.split(`/clubs/${clubId}/`)[1] ?? ''
    const segment = suffix.split('/')[0] ?? ''
    return visibleTabs.some((tab) => tab.path === segment) ? segment : ''
  }, [location.pathname, clubId, visibleTabs])

  return (
    <Box>
      <AsyncState loading={loading} error={error}>
        <Typography variant="h4" gutterBottom>
          {club?.name}
        </Typography>
        <Tabs value={activeTab} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile sx={{ mb: 3 }}>
          {visibleTabs.map((tab) => (
            <Tab
              key={tab.path}
              value={tab.path}
              label={tab.label}
              component={RouterLink}
              to={tab.path ? `/clubs/${clubId}/${tab.path}` : `/clubs/${clubId}`}
            />
          ))}
        </Tabs>
        <Outlet context={{ club, reload, silentReload }} />
      </AsyncState>
    </Box>
  )
}
