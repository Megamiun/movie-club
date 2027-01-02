import LogoutIcon from '@mui/icons-material/Logout'
import SwapHorizIcon from '@mui/icons-material/SwapHoriz'
import SettingsIcon from '@mui/icons-material/Settings'
import TuneIcon from '@mui/icons-material/Tune'
import {
  Alert,
  AppBar,
  Avatar,
  Box,
  Button,
  Container,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Divider,
  List,
  ListItemButton,
  ListItemText,
  Snackbar,
  Stack,
  Switch,
  Toolbar,
  Typography,
} from '@mui/material'
import { useColorScheme } from '@mui/material/styles'
import { useRef, useState } from 'react'
import { Link as RouterLink, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { clubsApi } from '../api/clubs'
import type { Club } from '../api/types'
import { CreateClubForm } from '../components/CreateClubForm'
import { membersApi } from '../api/members'
import { ApiError } from '../api/client'
import { useAsync } from '../hooks/useAsync'
import { useResolvedColorMode } from '../hooks/useResolvedColorMode'
import { useAuth } from '../auth/useAuth'
import { useDateDisplay } from '../settings/useDateDisplay'
import { useMemberPhotos } from '../settings/useMemberPhotos'
import { initials } from '../utils/members'

/** Personal display preferences: theme, member photos vs. initials, date format. */
function SettingsDialog() {
  const [open, setOpen] = useState(false)
  const { setMode } = useColorScheme()
  const { showPhotos, setShowPhotos } = useMemberPhotos()
  const { dateStyle, setDateStyle } = useDateDisplay()
  const isDark = useResolvedColorMode() === 'dark'
  const isIso = dateStyle === 'iso'

  return (
    <>
      <IconButton color="inherit" onClick={() => setOpen(true)} title="Display settings">
        <TuneIcon />
      </IconButton>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Display settings</DialogTitle>
        <DialogContent>
          <Stack spacing={1} sx={{ mt: 1, '& .MuiFormControlLabel-label': { whiteSpace: 'nowrap' } }}>
            <FormControlLabel
              control={<Switch checked={isDark} onChange={(e) => setMode(e.target.checked ? 'dark' : 'light')} />}
              label="Dark mode"
            />
            <FormControlLabel
              control={<Switch checked={showPhotos} onChange={(e) => setShowPhotos(e.target.checked)} />}
              label="Show member photos instead of initials"
            />
            <FormControlLabel
              control={<Switch checked={isIso} onChange={(e) => setDateStyle(e.target.checked ? 'iso' : 'compact')} />}
              label='Show dates as "2026-09-13" instead of "13 Sep 2026"'
            />
          </Stack>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Clicking the viewer's own avatar opens a file picker and uploads straight away -- no separate profile page
 * exists yet for this, and a photo is the only thing about a member's own account that's ever user-editable here
 * (name/username/email all come from registration). Self-service only (see MemberService.uploadPhoto). */
function OwnPhotoUploader() {
  const { member, updateMember } = useAuth()
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!member) return null

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setUploading(true)
    setError(null)
    try {
      const updated = await membersApi.uploadPhoto(member.id, file)
      updateMember(updated)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong uploading your photo')
    } finally {
      setUploading(false)
    }
  }

  return (
    <>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={handleFileChange} />
      <IconButton
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        title="Change your photo"
        sx={{ p: 0.25 }}
      >
        <Avatar src={member.photoUrl ?? undefined} sx={{ width: 28, height: 28, fontSize: '0.7rem' }}>
          {initials(member.name)}
        </Avatar>
      </IconButton>
      <Snackbar open={Boolean(error)} autoHideDuration={5000} onClose={() => setError(null)}>
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      </Snackbar>
    </>
  )
}

/** Header title with a swap icon that opens the club switcher. Shows the club's name while inside one. */
function ClubSwitcher({ clubId }: { clubId?: string }) {
  const { data: clubs } = useAsync(() => clubsApi.list(), [clubId])
  const [switchOpen, setSwitchOpen] = useState(false)

  return (
    <>
      <Stack direction="row" spacing={0.5} sx={{ flexGrow: 1, alignItems: 'center', minWidth: 0 }}>
        <Typography
          variant="h6"
          noWrap
          component={RouterLink}
          to={clubId ? `/clubs/${clubId}` : '/'}
          sx={{ color: 'inherit', textDecoration: 'none' }}
        >
          {clubId ? clubs?.find((club) => club.id === clubId)?.name : 'Movie Club'}
        </Typography>
        <IconButton
          color="inherit"
          size="small"
          onClick={() => setSwitchOpen(true)}
          disabled={!clubs}
          title="Switch club"
        >
          <SwapHorizIcon fontSize="small" />
        </IconButton>
      </Stack>
      {clubs && switchOpen && (
        <ClubSwitchDialog clubs={clubs} currentClubId={clubId} onClose={() => setSwitchOpen(false)} />
      )}
    </>
  )
}

function ClubSwitchDialog({
  clubs,
  currentClubId,
  onClose,
}: {
  clubs: Club[]
  currentClubId?: string
  onClose: () => void
}) {
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const switchTo = (clubId: string) => {
    onClose()
    if (!currentClubId) navigate(`/clubs/${clubId}`)
    else if (clubId !== currentClubId) navigate(pathname.replace(`/clubs/${currentClubId}`, `/clubs/${clubId}`))
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Clubs</DialogTitle>
      <DialogContent>
        <List dense>
          {clubs.map((club) => (
            <ListItemButton key={club.id} selected={club.id === currentClubId} onClick={() => switchTo(club.id)}>
              <ListItemText primary={club.name} />
            </ListItemButton>
          ))}
        </List>
        <Divider sx={{ my: 2 }} />
        <Typography variant="subtitle2" gutterBottom>
          New club
        </Typography>
        <CreateClubForm
          onCreated={(club) => {
            onClose()
            navigate(`/clubs/${club.id}`)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

export function AppLayout() {
  const { member, logout } = useAuth()
  const navigate = useNavigate()
  const clubMatch = useMatch('/clubs/:clubId/*')

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <AppBar position="static">
        <Toolbar>
          {member ? (
            <ClubSwitcher clubId={clubMatch?.params.clubId} />
          ) : (
            <Typography
              variant="h6"
              component={RouterLink}
              to="/"
              sx={{ flexGrow: 1, color: 'inherit', textDecoration: 'none' }}
            >
              Movie Club
            </Typography>
          )}
          <SettingsDialog />
          {member && (
            <>
              {clubMatch && (
                <IconButton
                  color="inherit"
                  component={RouterLink}
                  to={`/clubs/${clubMatch.params.clubId}/settings`}
                  title="Club settings"
                >
                  <SettingsIcon />
                </IconButton>
              )}
              <OwnPhotoUploader />
              {member.isSiteAdmin && (
                <Button color="inherit" component={RouterLink} to="/admin" size="small" sx={{ mr: 1, ml: 1 }}>
                  Admin
                </Button>
              )}
              <IconButton color="inherit" onClick={handleLogout} title="Log out">
                <LogoutIcon />
              </IconButton>
            </>
          )}
        </Toolbar>
      </AppBar>
      <Container component="main" maxWidth="xl" sx={{ py: 3, flexGrow: 1 }}>
        <Outlet />
      </Container>
      <Box component="footer" sx={{ py: 2, textAlign: 'center' }}>
        <Typography variant="caption" color="text.secondary">
          This product uses the TMDB API but is not endorsed or certified by TMDB.
        </Typography>
      </Box>
    </Box>
  )
}
