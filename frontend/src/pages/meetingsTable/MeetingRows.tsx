import { Link as RouterLink } from 'react-router-dom'
import { Link, TableCell, TableRow, Typography } from '@mui/material'
import { useDroppable } from '@dnd-kit/core'
import { useForkRef } from '@mui/material/utils'
import { Fragment, memo } from 'react'
import type { MeetingWithPicks, RatingScale, Series } from '../../api/types'
import { type SeasonCodeInfo } from '../../hooks/useSeasonNumbers'
import { useTranslations } from '../../hooks/useTranslations'
import type { ClubOutletContext } from '../../layout/ClubOutletContext'
import { useDateDisplay } from '../../settings/useDateDisplay'
import { formatMeetingDate, isCurrentWeek } from '../../utils/date'
import { memberName } from '../../utils/members'
import { needsTranslations, resolveTitle } from '../../utils/title'
import type { MeetingDropData } from './shared'
import { meetingSeparator } from './shared'
import { DATE_TEXT_SX } from './shared'
import type { MeetingTypeFilters } from './shared'
import { groupEpisodesBySeries } from './shared'
import { MovieRow } from './MovieRow'
import { EpisodeRow } from './EpisodeRow'
import { currentWeekBg } from './shared'

function MeetingDropRow({
  meeting,
  columnCount,
  isHovered,
  hasAnyPicks,
  hasVisiblePicks,
  club,
  registerRow,
}: {
  meeting: MeetingWithPicks
  columnCount: number
  isHovered: boolean
  hasAnyPicks: boolean
  hasVisiblePicks: boolean
  club: ClubOutletContext['club']
  registerRow: (el: HTMLTableRowElement | null) => void
}) {
  const { setNodeRef } = useDroppable({
    id: `drop-${meeting.id}-header`,
    data: { meetingId: meeting.id } satisfies MeetingDropData,
  })
  const rowRef = useForkRef(setNodeRef, registerRow)
  const { dateStyle } = useDateDisplay()

  return (
    <TableRow
      ref={rowRef}
      sx={{
        '& td': {
          bgcolor: currentWeekBg(isCurrentWeek(meeting.date), isHovered) ?? 'action.hover',
          fontWeight: 600,
          borderTop: meetingSeparator,
        },
      }}
    >
      <TableCell width={28} />
      <TableCell sx={{ whiteSpace: 'nowrap' }}>
        <Link component={RouterLink} to={`/meetings/${meeting.id}`} underline="hover" color="inherit" sx={DATE_TEXT_SX}>
          {formatMeetingDate(meeting.date, dateStyle)}
        </Link>
      </TableCell>
      <TableCell colSpan={columnCount - 2}>
        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 400 }}>
          {meeting.assignedMemberId ? memberName(club.members, meeting.assignedMemberId) : 'Shared / merged'}
          {hasAnyPicks && !hasVisiblePicks && ' · Hidden by filters'}
        </Typography>
      </TableCell>
    </TableRow>
  )
}

function SeriesTitle({ series, club }: { series: Series; club: ClubOutletContext['club'] }) {
  const translations = useTranslations(
    'series',
    series.globalSeriesId,
    series.translations,
    needsTranslations(series, club),
  )
  return <>{resolveTitle({ ...series, translations }, club)}</>
}

// `memo`d: relies on the stable callbacks `MeetingsPage` passes.
export const MeetingRows = memo(function MeetingRows({
  meeting,
  club,
  scales,
  myMemberId,
  columnCount,
  seasonNumbers,
  typeFilters,
  isHovered,
  onMovieRate,
  onEpisodeRate,
  registerRow,
}: {
  meeting: MeetingWithPicks
  club: ClubOutletContext['club']
  scales: RatingScale[]
  myMemberId: string | null
  columnCount: number
  seasonNumbers: Map<string, SeasonCodeInfo> | null
  typeFilters: MeetingTypeFilters
  isHovered: boolean
  onMovieRate: (
    meetingId: string,
    movieId: string,
    memberId: string,
    quality: string | null | undefined,
    sentiment: string | null | undefined,
    onlyIfCurrent?: { quality?: string | null; sentiment?: string | null },
  ) => void
  onEpisodeRate: (
    meetingId: string,
    episodeId: string,
    memberId: string,
    quality: string | null | undefined,
    sentiment: string | null | undefined,
    onlyIfCurrent?: { quality?: string | null; sentiment?: string | null },
  ) => void
  registerRow: (meetingId: string, el: HTMLTableRowElement | null) => void
}) {
  const hasAnyPicks = meeting.movies.length > 0 || meeting.episodes.length > 0
  const visibleMovies = typeFilters.showMovies ? meeting.movies : []
  const visibleEpisodeGroups = typeFilters.showEpisodes ? groupEpisodesBySeries(meeting.episodes) : []
  const hasVisiblePicks = visibleMovies.length > 0 || visibleEpisodeGroups.length > 0

  // The date rides on the block's first visible line. An empty meeting needs `MeetingDropRow` for it.
  const firstGroupHasLabelRow = visibleMovies.length === 0 && Boolean(visibleEpisodeGroups[0]?.series)
  const { dateStyle } = useDateDisplay()
  const formattedDate = formatMeetingDate(meeting.date, dateStyle)
  const thisWeek = isCurrentWeek(meeting.date)
  const blockHeader = { date: formattedDate, isThisWeek: thisWeek, isHovered }

  return (
    <Fragment>
      {hasVisiblePicks ? (
        firstGroupHasLabelRow && (
          <TableRow
            ref={(el: HTMLTableRowElement | null) => registerRow(meeting.id, el)}
            sx={{ borderTop: meetingSeparator, bgcolor: currentWeekBg(thisWeek, isHovered) }}
          >
            <TableCell width={28} sx={{ border: 0, pb: 0 }} />
            <TableCell sx={{ fontWeight: 600, color: 'text.secondary', border: 0, pb: 0, whiteSpace: 'nowrap' }}>
              <Link
                component={RouterLink}
                to={`/meetings/${meeting.id}`}
                underline="hover"
                color="inherit"
                sx={DATE_TEXT_SX}
              >
                {formattedDate}
              </Link>
            </TableCell>
            <TableCell colSpan={columnCount - 2} sx={{ fontWeight: 600, color: 'text.secondary', border: 0, pb: 0 }}>
              <SeriesTitle series={visibleEpisodeGroups[0].series!} club={club} />
            </TableCell>
          </TableRow>
        )
      ) : (
        <MeetingDropRow
          meeting={meeting}
          columnCount={columnCount}
          isHovered={isHovered}
          hasAnyPicks={hasAnyPicks}
          hasVisiblePicks={hasVisiblePicks}
          club={club}
          registerRow={(el) => registerRow(meeting.id, el)}
        />
      )}
      {visibleMovies.map((pick, index) => (
        <MovieRow
          key={pick.movie.id}
          pick={pick}
          club={club}
          scales={scales}
          myMemberId={myMemberId}
          meetingId={meeting.id}
          onRate={onMovieRate}
          blockHeader={index === 0 ? blockHeader : undefined}
          registerRow={index === 0 ? (el) => registerRow(meeting.id, el) : undefined}
        />
      ))}
      {visibleEpisodeGroups.map((group, groupIndex) => (
        <Fragment key={group.series?.id ?? group.picks[0].episode.id}>
          {group.series && !(groupIndex === 0 && firstGroupHasLabelRow) && (
            <TableRow>
              <TableCell colSpan={columnCount} sx={{ fontWeight: 600, color: 'text.secondary', border: 0, pb: 0 }}>
                <SeriesTitle series={group.series} club={club} />
              </TableCell>
            </TableRow>
          )}
          {group.picks.map((pick, pickIndex) => {
            const isFirstOverall =
              visibleMovies.length === 0 && groupIndex === 0 && pickIndex === 0 && !firstGroupHasLabelRow
            return (
              <EpisodeRow
                key={pick.episode.id}
                pick={pick}
                club={club}
                scales={scales}
                myMemberId={myMemberId}
                meetingId={meeting.id}
                seasonCode={seasonNumbers?.get(pick.episode.seasonId)}
                onRate={onEpisodeRate}
                blockHeader={isFirstOverall ? blockHeader : undefined}
                registerRow={isFirstOverall ? (el) => registerRow(meeting.id, el) : undefined}
              />
            )
          })}
        </Fragment>
      ))}
    </Fragment>
  )
})
