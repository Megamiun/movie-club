import { lazy, Suspense } from 'react'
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
import { NoClubPage } from './pages/NoClubPage'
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
import { RankingPage } from './pages/RankingPage'
import { theme } from './theme'
import { getLastVisitedClubId } from './utils/lastVisitedClub'
import { clubsApi } from './api/clubs'
import { AsyncState } from './components/AsyncState'
import { useAsync } from './hooks/useAsync'

const WrappedPage = lazy(() => import('./pages/WrappedPage').then((module) => ({ default: module.WrappedPage })))

/** Redirects to the last-visited club, or to the first club if that one is gone. Members with no clubs are asked to create one. */
function HomeRedirect() {
  const { data: clubs, loading, error } = useAsync(() => clubsApi.list(), [])
  if (!clubs)
    return (
      <AsyncState loading={loading} error={error}>
        {null}
      </AsyncState>
    )
  if (clubs.length === 0) return <NoClubPage />
  const lastClubId = getLastVisitedClubId()
  const target = clubs.find((club) => club.id === lastClubId) ?? clubs[0]
  return <Navigate to={`/clubs/${target.id}`} replace />
}

function clubPathForPublic(pathname: string): string {
  const [clubId, section, id, sub, subId] = pathname
    .replace(/^\/public\//, '')
    .split('/')
    .filter(Boolean)
  const clubBase = `/clubs/${clubId}`
  if (section === 'meetings' && id) return `/meetings/${id}`
  if (section === 'series' && !id) return `${clubBase}/series`
  if (section === 'series' && id && sub === 'seasons' && subId) return `/seasons/${subId}?clubId=${clubId}`
  if (section === 'series' && id) return `/series/${id}?clubId=${clubId}`
  if (section === 'watchlist' || section === 'calendar' || section === 'ranking') return `${clubBase}/${section}`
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

                  <Route
                    path="/clubs/:clubId/wrapped/:year"
                    element={
                      <RequireAuth>
                        <Suspense fallback={null}>
                          <WrappedPage />
                        </Suspense>
                      </RequireAuth>
                    }
                  />

                  <Route element={<AppLayout />}>
                    <Route path="/clubs/:clubId" element={<ClubLayout />}>
                      <Route index element={<MeetingsPage />} />
                      <Route path="series" element={<SeriesListPage />} />
                      <Route path="watchlist" element={<WatchlistPage />} />
                      <Route path="ranking" element={<RankingPage />} />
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
                    <Route path="/invite" element={<InvitePage />} />
                    <Route path="/admin" element={<AdminPage />} />
                  </Route>

                  <Route path="*" element={<Navigate to="/" replace />} />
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
