import CssBaseline from '@mui/material/CssBaseline'
import { ThemeProvider } from '@mui/material/styles'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { RequireAuth } from './auth/RequireAuth'
import { DateDisplayProvider } from './settings/DateDisplayContext'
import { MemberPhotoProvider } from './settings/MemberPhotoContext'
import { RatingDisplayProvider } from './settings/RatingDisplayContext'
import { AppLayout } from './layout/AppLayout'
import { ClubLayout } from './layout/ClubLayout'
import { AdminPage } from './pages/AdminPage'
import { CalendarPage } from './pages/CalendarPage'
import { ClubSettingsPage } from './pages/ClubSettingsPage'
import { ClubsPage } from './pages/ClubsPage'
import { DashboardPage } from './pages/DashboardPage'
import { InvitePage } from './pages/InvitePage'
import { LoginPage } from './pages/LoginPage'
import { MeetingDetailPage } from './pages/MeetingDetailPage'
import { MeetingsPage } from './pages/MeetingsPage'
import { RegisterPage } from './pages/RegisterPage'
import { SeasonDetailPage } from './pages/SeasonDetailPage'
import { SeriesDetailPage } from './pages/SeriesDetailPage'
import { SeriesListPage } from './pages/SeriesListPage'
import { WatchlistPage } from './pages/WatchlistPage'
import { theme } from './theme'
import { getLastVisitedClubId } from './utils/lastVisitedClub'

/** Sends a returning member straight into their last-visited club instead of always landing on the bare club
 * list -- "last visited" doubles as "home", updated automatically by `ClubLayout` on every club-scoped page visit
 * (no separate "set as home" control needed). Falls back to the club list when nothing's stored yet, or if the
 * remembered club turns out to be stale (left/deleted) -- same as any other broken deep link, not specially
 * handled here. */
function HomeRedirect() {
  const lastClubId = getLastVisitedClubId()
  return <Navigate to={lastClubId ? `/clubs/${lastClubId}` : '/clubs'} replace />
}

function clubPathForPublic(pathname: string): string {
  const [clubId, section, id, sub, subId] = pathname.replace(/^\/public\//, '').split('/').filter(Boolean)
  const clubBase = `/clubs/${clubId}`
  if (section === 'meetings' && id) return `/meetings/${id}`
  if (section === 'series' && !id) return `${clubBase}/series`
  if (section === 'series' && id && sub === 'seasons' && subId) return `/seasons/${subId}?clubId=${clubId}`
  if (section === 'series' && id) return `/series/${id}?clubId=${clubId}`
  if (section === 'watchlist' || section === 'calendar') return `${clubBase}/${section}`
  return clubBase
}

function PublicRedirect() {
  const { pathname } = useLocation()
  return <Navigate to={clubPathForPublic(pathname)} replace />
}

function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <AuthProvider>
          <MemberPhotoProvider>
            <RatingDisplayProvider>
              <DateDisplayProvider>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />

                  <Route path="/public/*" element={<PublicRedirect />} />

                  <Route element={<AppLayout />}>
                    <Route path="/clubs/:clubId" element={<ClubLayout />}>
                      <Route index element={<MeetingsPage />} />
                      <Route path="series" element={<SeriesListPage />} />
                      <Route path="watchlist" element={<WatchlistPage />} />
                      <Route path="calendar" element={<CalendarPage />} />
                      <Route path="dashboard" element={<DashboardPage />} />
                      <Route
                        path="settings"
                        element={
                          <RequireAuth>
                            <ClubSettingsPage />
                          </RequireAuth>
                        }
                      />
                      <Route path="overview" element={<Navigate to="../settings" replace />} />
                    </Route>
                    <Route path="/meetings/:meetingId" element={<MeetingDetailPage />} />
                    <Route path="/series/:seriesId" element={<SeriesDetailPage />} />
                    <Route path="/seasons/:seasonId" element={<SeasonDetailPage />} />
                  </Route>

                  <Route
                    element={
                      <RequireAuth>
                        <AppLayout />
                      </RequireAuth>
                    }
                  >
                    <Route index element={<HomeRedirect />} />
                    <Route path="/clubs" element={<ClubsPage />} />
                    <Route path="/invite" element={<InvitePage />} />
                    <Route path="/admin" element={<AdminPage />} />
                  </Route>

                  <Route path="*" element={<Navigate to="/clubs" replace />} />
                </Routes>
              </DateDisplayProvider>
            </RatingDisplayProvider>
          </MemberPhotoProvider>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  )
}

export default App
