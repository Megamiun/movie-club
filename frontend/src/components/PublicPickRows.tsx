import { Box, Chip, Stack, Typography } from '@mui/material'
import type { MeetingEpisodePick, MeetingMoviePick, PublicMember, RatingScale } from '../api/types'
import { CountryFlags } from './CountryFlags'
import { ImdbLink } from './ImdbLink'
import { PublicMemberBadge } from './PublicMemberBadge'
import { TruncatedList } from './TruncatedList'
import type { PublicClubOutletContext } from '../layout/PublicClubOutletContext'
import { formatDuration } from '../utils/duration'
import { episodeCode } from '../utils/episode'
import { ratingLabel } from '../utils/rating'
import { resolveTitle } from '../utils/title'

export function ReviewChips({ reviews, members, scales }: { reviews: { memberId: string; qualityOptionId: string | null; sentimentOptionId: string | null }[]; members: Map<string, PublicMember>; scales: RatingScale[] }) {
  const quality = scales.find((s) => s.type === 'QUALITY')
  const sentiment = scales.find((s) => s.type === 'SENTIMENT')

  return (
    <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
      {reviews.map((review) => {
        const qualityLabel = quality?.options.find((o) => o.id === review.qualityOptionId)
        const sentimentLabel = sentiment?.options.find((o) => o.id === review.sentimentOptionId)
        const label = [qualityLabel?.label, sentimentLabel?.label].filter(Boolean).join(' / ')
        return (
          <Stack key={review.memberId} direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
            <PublicMemberBadge member={members.get(review.memberId)} size={20} />
            {label && <Chip label={label} size="small" variant="outlined" />}
          </Stack>
        )
      })}
    </Stack>
  )
}

/** Shared by [PublicMoviePickRow]/[PublicEpisodePickRow] -- same fields and formatting utilities as the private
 * Meetings table's columns, just flowing as one line instead of a fixed grid, so an absent field is omitted
 * entirely rather than shown as "—". */
function PickMetaLine({
  year,
  director,
  directorImdbId,
  runtimeMinutes,
  genre,
  originCountry,
  rating,
}: {
  year: number | null
  director: string | null
  directorImdbId: string | null
  runtimeMinutes: number | null
  genre: string[] | null
  originCountry: string[] | null
  rating: string | null
}) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap', mt: 0.5 }}>
      {year && (
        <Typography variant="body2" color="text.secondary">
          {year}
        </Typography>
      )}
      {director && (
        <Typography variant="body2" color="text.secondary">
          {directorImdbId ? (
            <ImdbLink imdbId={directorImdbId} kind="name" variant="text">
              {director}
            </ImdbLink>
          ) : (
            director
          )}
        </Typography>
      )}
      {runtimeMinutes && (
        <Typography variant="body2" color="text.secondary">
          {formatDuration(runtimeMinutes)}
        </Typography>
      )}
      {genre && genre.length > 0 && <TruncatedList items={genre} maxChars={20} />}
      {originCountry && originCountry.length > 0 && <CountryFlags codes={originCountry} />}
      {rating && (
        <Typography variant="body2" color="text.secondary">
          {rating}
        </Typography>
      )}
    </Stack>
  )
}

export function PublicMoviePickRow({
  pick,
  club,
  members,
  scales,
}: {
  pick: MeetingMoviePick
  club: PublicClubOutletContext['club']
  members: Map<string, PublicMember>
  scales: RatingScale[]
}) {
  return (
    <Box sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <PublicMemberBadge member={members.get(pick.movie.chosenById)} />
        <Typography variant="body1" sx={{ fontWeight: 600 }}>
          {resolveTitle(pick.movie, club)}
        </Typography>
        <ImdbLink imdbId={pick.movie.imdbId} />
      </Stack>
      <PickMetaLine
        year={pick.movie.year}
        director={pick.movie.director}
        directorImdbId={pick.movie.directorImdbId}
        runtimeMinutes={pick.movie.runtimeMinutes}
        genre={pick.movie.genre}
        originCountry={pick.movie.originCountry}
        rating={ratingLabel(pick.movie)}
      />
      {pick.reviews.length > 0 && (
        <Box sx={{ mt: 1 }}>
          <ReviewChips reviews={pick.reviews} members={members} scales={scales} />
        </Box>
      )}
    </Box>
  )
}

export function PublicEpisodePickRow({
  pick,
  club,
  members,
  scales,
  seasonInfo,
}: {
  pick: MeetingEpisodePick
  club: PublicClubOutletContext['club']
  members: Map<string, PublicMember>
  scales: RatingScale[]
  seasonInfo?: { number: number; seasonDigits: number; episodeDigits: number }
}) {
  const code = episodeCode(seasonInfo?.number, pick.episode.number, seasonInfo?.seasonDigits, seasonInfo?.episodeDigits)
  const seriesTitle = pick.series ? resolveTitle(pick.series, club) : null
  // Same preference order as the private table's own `displayYear` -- the episode's own air year first (more
  // precise than the series' year), falling back to the series' year when it hasn't aired/been refreshed yet.
  const year = pick.episode.airDate ? Number(pick.episode.airDate.slice(0, 4)) : (pick.series?.year ?? null)
  // Same series-creator fallback as the private table -- directorImdbId only applies when director actually
  // came from the episode's own field, not the series-level fallback.
  const director = pick.episode.director ?? pick.series?.creator ?? null
  const directorImdbId = pick.episode.director ? pick.episode.directorImdbId : null

  return (
    <Box sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        {pick.series && <PublicMemberBadge member={members.get(pick.series.chosenById)} />}
        <Typography variant="body1" sx={{ fontWeight: 600 }}>
          {seriesTitle ? `${seriesTitle} ${code}` : code}
          {pick.episode.title ? ` - ${pick.episode.title}` : ''}
        </Typography>
        {pick.episode.imdbId && <ImdbLink imdbId={pick.episode.imdbId} />}
      </Stack>
      <PickMetaLine
        year={year}
        director={director}
        directorImdbId={directorImdbId}
        runtimeMinutes={pick.episode.runtimeMinutes}
        genre={pick.series?.genre ?? null}
        originCountry={pick.series?.originCountry ?? null}
        rating={ratingLabel(pick.episode)}
      />
      {pick.reviews.length > 0 && (
        <Box sx={{ mt: 1 }}>
          <ReviewChips reviews={pick.reviews} members={members} scales={scales} />
        </Box>
      )}
    </Box>
  )
}
