import BookmarkAddIcon from '@mui/icons-material/BookmarkAdd'
import RefreshIcon from '@mui/icons-material/Refresh'
import TranslateIcon from '@mui/icons-material/Translate'
import TvIcon from '@mui/icons-material/Tv'
import { Box, IconButton, Typography } from '@mui/material'
import { useState } from 'react'
import { Link as RouterLink } from 'react-router-dom'
import { ApiError } from '../../api/client'
import { mediaItemsApi } from '../../api/mediaItems'
import { seriesApi } from '../../api/series'
import type { ClubMember, MeetingEpisodePick, RatingScale, Translation } from '../../api/types'
import { watchlistApi } from '../../api/watchlist'
import { useAuth } from '../../auth/useAuth'
import { MemberBadge } from '../../components/MemberBadge'
import type { SeasonCodeInfo } from '../../hooks/useSeasonNumbers'
import { useTranslations } from '../../hooks/useTranslations'
import { episodeCode } from '../../utils/episode'
import { visibleRatingMembers } from '../../utils/members'
import { ratingLabel } from '../../utils/rating'
import { needsTranslations, resolveTitle, type LanguagePreferences } from '../../utils/title'
import { EpisodeItem, type RateEpisode } from './EpisodeItem'
import { Fact } from './Fact'
import { ImdbScore } from './ImdbScore'
import { PickCard } from './PickCard'
import { TitleDialog } from './TitleDialog'

const NO_TRANSLATIONS: Translation[] = []

function summaryOf(picks: MeetingEpisodePick[], seasonNumbers: Map<string, SeasonCodeInfo> | null): string {
  const seasons = [...new Set(picks.map((pick) => seasonNumbers?.get(pick.episode.seasonId)?.number))]
  const count = picks.length === 1 ? '1 episode' : `${picks.length} episodes`
  if (seasons.includes(undefined)) return count
  return `${seasons.length === 1 ? 'Season' : 'Seasons'} ${seasons.join(', ')} · ${count}`
}

interface SeriesBlockProps {
  picks: MeetingEpisodePick[]
  meetingId: string
  clubId: string
  members: ClubMember[]
  scales: RatingScale[]
  languagePrefs: LanguagePreferences
  seasonNumbers: Map<string, SeasonCodeInfo> | null
  onRate: RateEpisode
  onChange: () => void
}

/** One series' episodes in a meeting: a card like a movie's, with a line per episode and everyone's ratings on it. */
export function SeriesBlock({
  picks,
  meetingId,
  clubId,
  members,
  scales,
  languagePrefs,
  seasonNumbers,
  onRate,
  onChange,
}: SeriesBlockProps) {
  const { member: viewer } = useAuth()
  const { series } = picks[0]
  const [expandedById, setExpandedById] = useState<Record<string, boolean>>({})
  const [titleDialogOpen, setTitleDialogOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const translations = useTranslations(
    'series',
    series?.globalSeriesId ?? '',
    series?.translations ?? NO_TRANSLATIONS,
    series !== null && (needsTranslations(series, languagePrefs) || titleDialogOpen),
  )
  const title = series ? resolveTitle({ ...series, translations }, languagePrefs) : 'Series'
  const ratingMembers = visibleRatingMembers(members, viewer !== null)
  const severalSeasons = new Set(picks.map((pick) => pick.episode.seasonId)).size > 1
  const ratingColumn = `fit-content(${Math.min(28, 60 / Math.max(1, ratingMembers.length))}%)`
  const episodesSummary = summaryOf(picks, seasonNumbers)
  const score = series && <ImdbScore imdbId={series.imdbId} rating={ratingLabel(series)} />

  const run = async (action: () => Promise<unknown>) => {
    setError(null)
    try {
      await action()
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    }
  }

  return (
    <>
      <PickCard
        title={title}
        posterUrl={series?.posterUrl ?? null}
        countries={series?.originCountry ?? null}
        chooser={members.find((m) => m.memberId === series?.chosenById)}
        error={error}
        actions={
          series && (
            <>
              {viewer && (
                <>
                  <IconButton size="small" onClick={() => setTitleDialogOpen(true)} title="Title">
                    <TranslateIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    onClick={() => run(() => mediaItemsApi.refreshMetadata(series.mediaItemId!))}
                    disabled={!series.mediaItemId}
                    title="Refresh metadata"
                  >
                    <RefreshIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    onClick={() => run(() => watchlistApi.add(clubId, 'SERIES', series.tmdbId!))}
                    disabled={!series.tmdbId}
                    title="Add to watchlist"
                  >
                    <BookmarkAddIcon fontSize="small" />
                  </IconButton>
                </>
              )}
              <IconButton
                size="small"
                component={RouterLink}
                to={`/series/${series.globalSeriesId}?clubId=${clubId}`}
                title="All seasons and series ratings"
              >
                <TvIcon fontSize="small" />
              </IconButton>
            </>
          )
        }
        summary={
          <Typography variant="body2" color="text.secondary">
            {episodesSummary}
            {score && <> · {score}</>}
          </Typography>
        }
        details={
          <>
            <Fact label="Year">{series?.year}</Fact>
            <Fact label="IMDb rating">{score}</Fact>
            <Fact label="Creator">{series?.creator}</Fact>
            <Fact label="Genre">{series?.genre?.join(', ')}</Fact>
            <Fact label="In this meeting">{episodesSummary}</Fact>
          </>
        }
      >
        {(startsExpanded) => {
          const isExpanded = ({ episode }: MeetingEpisodePick) => expandedById[episode.id] ?? startsExpanded
          return (
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: ['minmax(0, 1fr)', ...ratingMembers.map(() => ratingColumn), '28px'].join(' '),
                columnGap: 1,
                alignItems: 'center',
              }}
            >
              {!picks.every(isExpanded) && (
                <>
                  <span />
                  {ratingMembers.map((m) => (
                    <Box key={m.memberId} sx={{ justifySelf: 'center' }}>
                      <MemberBadge member={m} />
                    </Box>
                  ))}
                  <span />
                </>
              )}
              {picks.map((pick) => {
                const season = seasonNumbers?.get(pick.episode.seasonId)
                return (
                  <EpisodeItem
                    key={pick.episode.id}
                    pick={pick}
                    code={episodeCode(
                      severalSeasons ? season?.number : undefined,
                      pick.episode.number,
                      season?.seasonDigits,
                      season?.episodeDigits,
                    )}
                    meetingId={meetingId}
                    members={ratingMembers}
                    expanded={isExpanded(pick)}
                    onToggle={() => setExpandedById((prev) => ({ ...prev, [pick.episode.id]: !isExpanded(pick) }))}
                    scales={scales}
                    onRate={onRate}
                    onChange={onChange}
                  />
                )
              })}
            </Box>
          )
        }}
      </PickCard>

      {titleDialogOpen && series && (
        <TitleDialog
          current={series}
          translations={translations}
          onSave={async ({ preference, customTitle, languageCode }) => {
            await seriesApi.updateDisplayTitle(clubId, series.id, preference, customTitle, languageCode)
            onChange()
          }}
          onClose={() => setTitleDialogOpen(false)}
        />
      )}
    </>
  )
}
