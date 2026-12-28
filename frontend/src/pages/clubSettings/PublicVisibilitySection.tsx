import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import { Alert, Box, FormControlLabel, IconButton, Stack, Switch, TextField, Typography } from '@mui/material'
import { useState } from 'react'
import { clubsApi } from '../../api/clubs'
import { ApiError } from '../../api/client'
import type { ClubDetail } from '../../api/types'
import { useAuth } from '../../auth/useAuth'

export function PublicVisibilitySection({ club, onChange }: { club: ClubDetail; onChange: () => void }) {
  const { member: me } = useAuth()
  const myMembership = club.members.find((m) => m.memberId === me?.id)
  const isAdmin = myMembership?.role === 'ADMIN'
  const [checked, setChecked] = useState(club.isPubliclyViewable)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [syncedPublic, setSyncedPublic] = useState(club.isPubliclyViewable)
  if (club.isPubliclyViewable !== syncedPublic) {
    setSyncedPublic(club.isPubliclyViewable)
    setChecked(club.isPubliclyViewable)
  }

  if (!isAdmin) return null

  const publicUrl = `${window.location.origin}/clubs/${club.id}`

  const handleChange = async (value: boolean) => {
    setChecked(value)
    setError(null)
    try {
      await clubsApi.updatePublicVisibility(club.id, value)
      onChange()
    } catch (err) {
      setChecked(club.isPubliclyViewable)
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(publicUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Box>
      <Typography variant="h6" gutterBottom>
        Public visibility
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 1 }}>
          {error}
        </Alert>
      )}
      <FormControlLabel
        control={<Switch checked={checked} onChange={(e) => handleChange(e.target.checked)} />}
        label="Anyone with the link can view this club's meetings, watchlist, and calendar (read-only)"
      />
      {checked && (
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 1 }}>
          <TextField
            size="small"
            value={publicUrl}
            slotProps={{ input: { readOnly: true } }}
            sx={{ flexGrow: 1, maxWidth: 480 }}
          />
          <IconButton size="small" onClick={handleCopy} title="Copy link">
            <ContentCopyIcon fontSize="small" />
          </IconButton>
          {copied && (
            <Typography variant="caption" color="success.main">
              Copied!
            </Typography>
          )}
        </Stack>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        Each member still chooses, per club, whether their own reviews and watchlist show up there -- see the checkboxes
        in the Members table below.
      </Typography>
    </Box>
  )
}
