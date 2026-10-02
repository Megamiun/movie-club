import CssBaseline from '@mui/material/CssBaseline'
import { ThemeProvider } from '@mui/material/styles'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { RequireAuth } from './auth/RequireAuth'
import { DateDisplayProvider } from './settings/DateDisplayContext'
import { MemberPhotoProvider } from './settings/MemberPhotoContext'
import { RatingDisplayProvider } from './settings/RatingDisplayContext'
import { AppLayout } from './layout/AppLayout'
import { ClubLayout } from './layout/ClubLayout'
import { PublicClubLayout } from './layout/PublicClubLayout'
import { AdminPage } from './pages/AdminPage'
import { CalendarPage } from './pages/CalendarPage'
import { ClubOverviewPage } from './pages/ClubOverviewPage'
import { ClubsPage } from './pages/ClubsPage'
import { ImportPage } from './pages/ImportPage'
import { InvitePage } from './pages/InvitePage'
import { LoginPage } from './pages/LoginPage'
import { MeetingDetailPage } from './pages/MeetingDetailPage'
import { MeetingsPage } from './pages/MeetingsPage'
import { PublicCalendarPage } from './pages/PublicCalendarPage'
import { PublicMeetingsPage } from './pages/PublicMeetingsPage'
import { PublicWatchlistPage } from './pages/PublicWatchlistPage'
import { RegisterPage } from './pages/RegisterPage'
import { SeasonDetailPage } from './pages/SeasonDetailPage'
import { SeriesDetailPage } from './pages/SeriesDetailPage'
import { SeriesListPage } from './pages/SeriesListPage'
import { WatchlistPage } from './pages/WatchlistPage'
import { theme } from './theme'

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

                  <Route path="/public/:clubId" element={<PublicClubLayout />}>
                    <Route index element={<PublicMeetingsPage />} />
                    <Route path="watchlist" element={<PublicWatchlistPage />} />
                    <Route path="calendar" element={<PublicCalendarPage />} />
                  </Route>

                  <Route
                    element={
                      <RequireAuth>
                        <AppLayout />
                      </RequireAuth>
                    }
                  >
                    <Route index element={<Navigate to="/clubs" replace />} />
                    <Route path="/clubs" element={<ClubsPage />} />
                    <Route path="/invite" element={<InvitePage />} />
                    <Route path="/admin" element={<AdminPage />} />
                    <Route path="/meetings/:meetingId" element={<MeetingDetailPage />} />
                    <Route path="/series/:seriesId" element={<SeriesDetailPage />} />
                    <Route path="/seasons/:seasonId" element={<SeasonDetailPage />} />

                    <Route path="/clubs/:clubId" element={<ClubLayout />}>
                      <Route index element={<MeetingsPage />} />
                      <Route path="series" element={<SeriesListPage />} />
                      <Route path="watchlist" element={<WatchlistPage />} />
                      <Route path="calendar" element={<CalendarPage />} />
                      <Route path="import" element={<ImportPage />} />
                      <Route path="overview" element={<ClubOverviewPage />} />
                    </Route>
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
