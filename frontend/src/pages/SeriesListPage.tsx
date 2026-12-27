import AddIcon from '@mui/icons-material/Add'
import { useAuth } from '../auth/AuthContext'
import { Alert, Box, Button, List, ListItem, ListItemButton, ListItemText, Stack, Typography } from '@mui/material'
import { useState, type FormEvent } from 'react'
import { Link as RouterLink, useOutletContext } from 'react-router-dom'
import { seriesApi } from '../api/series'
import { ApiError } from '../api/client'
import type { TmdbSearchResult } from '../api/types'
import { AsyncState } from '../components/AsyncState'
import { ImdbLink } from '../components/ImdbLink'
import { TmdbSearchAutocomplete } from '../components/TmdbSearchAutocomplete'
import { useAsync } from '../hooks/useAsync'
import { useSmartPolling } from '../hooks/useSmartPolling'
import type { ClubOutletContext } from '../layout/ClubOutletContext'
import { resolveTitle } from '../utils/title'

export function SeriesListPage() {
  const { member } = useAuth()
  const { club } = useOutletContext<ClubOutletContext>()
  const { data: series, loading, error, reload, silentReload } = useAsync(() => seriesApi.list(club.id), [club.id])
  useSmartPolling(silentReload, 7500)
  const [selectedResult, setSelectedResult] = useState<TmdbSearchResult | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedResult) return
    setSubmitError(null)
    try {
      await seriesApi.addByTmdbId(club.id, selectedResult.tmdbId)
      setSelectedResult(null)
      reload()
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Box>
      <Typography variant="h5" gutterBottom>
        Series
      </Typography>

      <AsyncState loading={loading} error={error}>
        <List>
          {series?.length === 0 && <Typography color="text.secondary">No series followed yet.</Typography>}
          {series?.map((s) => (
            <ListItem key={s.id} divider disablePadding secondaryAction={<ImdbLink imdbId={s.imdbId} />}>
              <ListItemButton component={RouterLink} to={`/series/${s.globalSeriesId}?clubId=${club.id}`}>
                <ListItemText
                  primary={resolveTitle(s, club)}
                  secondary={[s.year, s.creator].filter(Boolean).join(' · ')}
                />
              </ListItemButton>
            </ListItem>
          ))}
        </List>
      </AsyncState>

      {member && (
        <Box component="form" onSubmit={handleAdd} sx={{ mt: 3 }}>
          {submitError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {submitError}
            </Alert>
          )}
          <Stack direction="row" spacing={1}>
            <TmdbSearchAutocomplete
              search={seriesApi.search}
              value={selectedResult}
              onChange={setSelectedResult}
              label="Search series by title, TMDb ID or IMDb link"
            />
            <Button type="submit" variant="contained" startIcon={<AddIcon />} disabled={!selectedResult}>
              Add series
            </Button>
          </Stack>
        </Box>
      )}
    </Box>
  )
}
