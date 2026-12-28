import CloseIcon from '@mui/icons-material/Close'
import { Box, IconButton } from '@mui/material'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { wrappedApi } from '../api/wrapped'
import { useAuth } from '../auth/useAuth'
import { useAsync } from '../hooks/useAsync'
import { useToday } from '../hooks/useToday'

const LAST_DAY_OF_JANUARY_SHOWN = 15

/** Announces the year that just ended, until the middle of January. Once closed, that year's never comes back. The
 * dashboard keeps a permanent link. */
export function WrappedBanner({ clubId }: { clubId: string }) {
  const { member } = useAuth()
  const today = useToday()
  const { data: years } = useAsync(() => wrappedApi.listYears(clubId), [clubId])
  const [closedKey, setClosedKey] = useState<string | null>(null)
  const isEarlyJanuary = today.getMonth() === 0 && today.getDate() <= LAST_DAY_OF_JANUARY_SHOWN
  const seasonYear = isEarlyJanuary ? today.getFullYear() - 1 : today.getFullYear()
  const key = `movieclub.wrappedBannerClosed:${member?.id}:${clubId}:${seasonYear}`

  if (!years?.includes(seasonYear) || closedKey === key || localStorage.getItem(key) !== null) return null

  const dismiss = () => {
    localStorage.setItem(key, 'true')
    setClosedKey(key)
  }

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        mb: 2,
        borderRadius: 2,
        color: '#fff',
        background: 'linear-gradient(100deg, #5c3d8f, #a8386a 60%, #a85a1c)',
      }}
    >
      <Box
        component={Link}
        to={`/clubs/${clubId}/wrapped/${seasonYear}`}
        sx={{ flex: 1, py: 1.5, pl: 2, color: 'inherit', textDecoration: 'none' }}
      >
        <strong>Your {seasonYear} Wrapped is here.</strong> See your year at the movies
      </Box>
      <IconButton color="inherit" onClick={dismiss} aria-label="Dismiss" sx={{ mr: 0.5 }}>
        <CloseIcon fontSize="small" />
      </IconButton>
    </Box>
  )
}
