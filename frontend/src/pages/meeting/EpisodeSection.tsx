import PlaylistAddIcon from '@mui/icons-material/PlaylistAdd'
import { Alert, Box, Chip, Divider, Stack, Typography } from '@mui/material'
import { useState } from 'react'
import { episodesApi } from '../../api/series'
import { ApiError } from '../../api/client'
import type { ClubMember, MeetingEpisodePick, MeetingWithPicks, RatingScale } from '../../api/types'
import { useAuth } from '../../auth/useAuth'
import { useAsync } from '../../hooks/useAsync'
import { useSmartPolling } from '../../hooks/useSmartPolling'
import { useSeasonNumbers } from '../../hooks/useSeasonNumbers'
import { episodeCode } from '../../utils/episode'
import { resolveTitle, type LanguagePreferences } from '../../utils/title'
import { groupEpisodesBySeries } from '../meetingsTable/shared'
import { AddEpisodesDialog } from './AddEpisodesDialog'
import type { RateEpisode } from './EpisodeItem'
import { SeriesBlock } from './SeriesBlock'

export function EpisodeSection({
  meetingId,
  clubId,
  scales,
  members,
  languagePrefs,
  picks,
  clubMeetings,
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
  clubMeetings: MeetingWithPicks[]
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
  const [submitError, setSubmitError] = useState<string | null>(null)
  // Unlike MovieSection, "Up next" suggestions alone still justify a heading, so this only counts as empty when
  // there's neither an episode nor a suggestion.
  const isEmpty = picks.length === 0 && (!member || (suggestions?.length ?? 0) === 0)

  const handleChange = () => {
    reloadSuggestions()
    onPicksChange()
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
            Series
          </Typography>

          <Stack spacing={1}>
            {groupEpisodesBySeries(picks).map(({ series, picks: seriesPicks }) => (
              <SeriesBlock
                key={series?.id ?? 'unknown'}
                picks={seriesPicks}
                meetingId={meetingId}
                clubId={clubId}
                members={members}
                scales={scales}
                languagePrefs={languagePrefs}
                seasonNumbers={seasonNumbers}
                onRate={onRate}
                onChange={handleChange}
              />
            ))}
          </Stack>

          {submitError && (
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

      {showAddForm && (
        <AddEpisodesDialog
          meetingId={meetingId}
          clubId={clubId}
          members={members}
          languagePrefs={languagePrefs}
          clubMeetings={clubMeetings}
          onAdded={handleChange}
          onClose={onCloseAddForm}
        />
      )}
    </Box>
  )
}
