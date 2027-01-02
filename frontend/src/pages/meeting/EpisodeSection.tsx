import PlaylistAddIcon from '@mui/icons-material/PlaylistAdd'
import { Alert, Box, Button, Chip, Dialog, DialogContent, DialogTitle, Divider, Stack, Typography } from '@mui/material'
import { useState, type FormEvent } from 'react'
import { episodesApi } from '../../api/series'
import { ApiError } from '../../api/client'
import type { ClubMember, EpisodeSearchResult, MeetingEpisodePick, RatingScale } from '../../api/types'
import { EpisodeSearchAutocomplete } from '../../components/EpisodeSearchAutocomplete'
import { useAuth } from '../../auth/useAuth'
import { useAsync } from '../../hooks/useAsync'
import { useSmartPolling } from '../../hooks/useSmartPolling'
import { useSeasonNumbers } from '../../hooks/useSeasonNumbers'
import { episodeCode } from '../../utils/episode'
import { resolveTitle, type LanguagePreferences } from '../../utils/title'
import { groupEpisodesBySeries } from '../meetingsTable/shared'
import { SeriesBlock, type RateEpisode } from './SeriesBlock'

export function EpisodeSection({
  meetingId,
  clubId,
  scales,
  members,
  languagePrefs,
  picks,
  onRate,
  onPicksChange,
  showAddForm,
  onCloseAddForm,
}: {
  meetingId: string
  clubId: string
  scales: RatingScale[]
  members: ClubMember[]
  languagePrefs: LanguagePreferences
  picks: MeetingEpisodePick[]
  onRate: RateEpisode
  onPicksChange: () => void
  showAddForm: boolean
  onCloseAddForm: () => void
}) {
  const { member } = useAuth()
  const {
    data: suggestions,
    reload: reloadSuggestions,
    silentReload: silentReloadSuggestions,
  } = useAsync(() => episodesApi.nextSuggestions(clubId), [clubId])
  useSmartPolling(silentReloadSuggestions, 7500)
  const seasonNumbers = useSeasonNumbers(picks.map((pick) => pick.episode.seasonId))
  const [selectedEpisode, setSelectedEpisode] = useState<EpisodeSearchResult | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  // Unlike MovieSection, "Up next" suggestions alone still justify a heading, so this only counts as empty when
  // there's neither an episode nor a suggestion.
  const isEmpty = picks.length === 0 && (!member || (suggestions?.length ?? 0) === 0)

  const handleChange = () => {
    reloadSuggestions()
    onPicksChange()
  }

  const handleAssign = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedEpisode) return
    setSubmitError(null)
    try {
      await episodesApi.assignToMeeting(selectedEpisode.episodeId, meetingId)
      setSelectedEpisode(null)
      handleChange()
      onCloseAddForm()
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  const handleQuickAssign = async (episodeId: string) => {
    setSubmitError(null)
    try {
      await episodesApi.assignToMeeting(episodeId, meetingId)
      handleChange()
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <Box>
      {!isEmpty && (
        <>
          <Divider sx={{ mb: 3 }} />
          <Typography variant="h6" gutterBottom>
            Episodes
          </Typography>

          <Stack spacing={3}>
            {groupEpisodesBySeries(picks).map(({ series, picks: seriesPicks }) => (
              <SeriesBlock
                key={series?.id ?? 'unknown'}
                picks={seriesPicks}
                meetingId={meetingId}
                members={members}
                scales={scales}
                languagePrefs={languagePrefs}
                seasonNumbers={seasonNumbers}
                onRate={onRate}
                onChange={handleChange}
              />
            ))}
          </Stack>

          {submitError && !showAddForm && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {submitError}
            </Alert>
          )}
          {member && suggestions && suggestions.length > 0 && (
            <Stack direction="row" useFlexGap spacing={1} sx={{ mt: 2, flexWrap: 'wrap', alignItems: 'center' }}>
              <Typography variant="body2" color="text.secondary">
                Up next:
              </Typography>
              {suggestions.map((suggestion) => (
                <Chip
                  key={suggestion.episodeId}
                  size="small"
                  icon={<PlaylistAddIcon fontSize="small" />}
                  label={`${resolveTitle(suggestion.series, languagePrefs)} ${episodeCode(suggestion.seasonNumber, suggestion.episodeNumber)}${suggestion.episodeTitle ? ` — ${suggestion.episodeTitle}` : ''}`}
                  onClick={() => handleQuickAssign(suggestion.episodeId)}
                />
              ))}
            </Stack>
          )}
        </>
      )}

      <Dialog open={showAddForm} onClose={onCloseAddForm} fullWidth maxWidth="sm">
        <DialogTitle>Add a series episode</DialogTitle>
        <DialogContent>
          <Box component="form" onSubmit={handleAssign} sx={{ mt: 1 }}>
            {submitError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {submitError}
              </Alert>
            )}
            <Stack spacing={1}>
              <EpisodeSearchAutocomplete
                clubId={clubId}
                value={selectedEpisode}
                onChange={setSelectedEpisode}
                languagePrefs={languagePrefs}
              />
              <Button type="submit" variant="contained">
                Assign to this meeting
              </Button>
            </Stack>
          </Box>
        </DialogContent>
      </Dialog>
    </Box>
  )
}
