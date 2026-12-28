import { Alert, Box, Button, Stack, TextField } from '@mui/material'
import { useState, type FormEvent } from 'react'
import { clubsApi } from '../api/clubs'
import { ApiError } from '../api/client'
import type { ClubDetail } from '../api/types'

export function CreateClubForm({ onCreated }: { onCreated: (club: ClubDetail) => void }) {
  const [name, setName] = useState('')
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    setSubmitError(null)
    try {
      onCreated(await clubsApi.create(name.trim()))
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong')
      setSubmitting(false)
    }
  }

  return (
    <Box component="form" onSubmit={handleCreate}>
      <Stack spacing={2}>
        {submitError && <Alert severity="error">{submitError}</Alert>}
        <Stack direction="row" spacing={1}>
          <TextField
            size="small"
            label="Club name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            fullWidth
          />
          <Button type="submit" variant="contained" disabled={submitting || !name.trim()}>
            Create
          </Button>
        </Stack>
      </Stack>
    </Box>
  )
}
