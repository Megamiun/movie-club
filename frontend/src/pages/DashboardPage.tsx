import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import { Box, Button, Stack, Typography } from '@mui/material'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import { dashboardApi } from '../api/dashboard'
import { meetingsApi } from '../api/meetings'
import { AsyncState } from '../components/AsyncState'
import { CategoryDistributionCard } from '../components/dashboard/CategoryDistributionCard'
import { DashboardPeriodControls } from '../components/dashboard/DashboardPeriodControls'
import { DurationStatsCard } from '../components/dashboard/DurationStatsCard'
import { GenreComparisonView } from '../components/dashboard/GenreComparisonView'
import { MemberProfileCard } from '../components/dashboard/MemberProfileCard'
import { TimelineCard } from '../components/dashboard/TimelineCard'
import { UnanimousPicksBanner } from '../components/dashboard/UnanimousPicksBanner'
import { WorldMapCard } from '../components/dashboard/WorldMapCard'
import { clubsApi } from '../api/clubs'
import { wrappedApi } from '../api/wrapped'
import { useAuth } from '../auth/useAuth'
import { useAsync } from '../hooks/useAsync'
import { useDashboardPeriod } from '../hooks/useDashboardPeriod'
import { useMovieHighlightTitle } from '../hooks/useMovieHighlightTitle'
import { useSmartPolling } from '../hooks/useSmartPolling'
import type { ClubOutletContext } from '../layout/ClubOutletContext'
import type { DashboardStats, RatingScale } from '../api/types'
import type { LanguagePreferences } from '../utils/title'
import { visibleRatingMembers } from '../utils/members'

function ImdbSummary({ stats, club }: { stats: DashboardStats; club: LanguagePreferences }) {
  const highestTitle = useMovieHighlightTitle(stats.highestImdbMovies[0], club)
  const lowestTitle = useMovieHighlightTitle(stats.lowestImdbMovies[0], club)
  if (stats.averageImdbRating == null) return null
  return (
    <>
      <Typography variant="body2" color="text.secondary">
        <Box component="span" sx={{ fontWeight: 600 }}>
          Average:
        </Box>{' '}
        {stats.averageImdbRating.toFixed(1)}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        <Box component="span" sx={{ fontWeight: 600 }}>
          Highest:
        </Box>{' '}
        {highestTitle} ({stats.highestImdbMovies[0]?.detail})
      </Typography>
      <Typography variant="body2" color="text.secondary">
        <Box component="span" sx={{ fontWeight: 600 }}>
          Lowest:
        </Box>{' '}
        {lowestTitle} ({stats.lowestImdbMovies[0]?.detail})
      </Typography>
    </>
  )
}

export function DashboardPage() {
  const { club } = useOutletContext<ClubOutletContext>()
  const period = useDashboardPeriod()
  const [searchParams, setSearchParams] = useSearchParams()
  const includeUnrated = searchParams.get('includeUnrated') === '1'
  const setIncludeUnrated = (next: boolean) => {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev)
        if (next) params.set('includeUnrated', '1')
        else params.delete('includeUnrated')
        return params
      },
      { replace: true },
    )
  }
  const requestedMemberId = searchParams.get('member')
  const memberId = club.members.some((member) => member.memberId === requestedMemberId) ? requestedMemberId : null
  const memberName = club.members.find((member) => member.memberId === memberId)?.name
  const selectedChooser = club.members.find((member) => member.memberId === memberId)
  const setMemberId = (next: string | null) => {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev)
        if (next) params.set('member', next)
        else params.delete('member')
        return params
      },
      { replace: true },
    )
  }

  const { data: years } = useAsync(() => meetingsApi.listYears(club.id), [club.id])
  const { member: viewer } = useAuth()
  const { data: wrappedYears } = useAsync(() => wrappedApi.listYears(club.id), [club.id, viewer?.id])
  const hasWrapped =
    !memberId || visibleRatingMembers(club.members, viewer !== null).some((member) => member.memberId === memberId)
  const shownWrappedYears = (hasWrapped ? (wrappedYears ?? []) : []).filter(
    (year) => period.mode !== 'year' || year === period.year,
  )
  const {
    data: stats,
    loading,
    error,
    silentReload,
  } = useAsync(
    () => dashboardApi.get(club.id, period.from ?? undefined, period.to ?? undefined, includeUnrated, memberId),
    [club.id, period.from, period.to, includeUnrated, memberId],
  )
  const { data: scales, silentReload: silentReloadScales } = useAsync(
    () => clubsApi.getRatingScales(club.id),
    [club.id],
  )
  useSmartPolling(() => {
    silentReload()
    silentReloadScales()
  }, 7500)
  const wrappedOwner = memberName ? `${memberName.split(' ')[0]}'s ` : viewer ? 'Your ' : ''
  const emojisOf = (type: RatingScale['type']) =>
    Object.fromEntries(
      (scales ?? [])
        .find((scale) => scale.type === type)
        ?.options.flatMap((option) => (option.emoji ? [[option.label, option.emoji] as const] : [])) ?? [],
    )

  return (
    <Box>
      <DashboardPeriodControls
        period={period}
        availableYears={years ?? []}
        includeUnrated={includeUnrated}
        onIncludeUnratedChange={setIncludeUnrated}
        members={club.members}
        memberId={memberId}
        onMemberChange={setMemberId}
      />
      {shownWrappedYears.length > 0 && (
        <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1, mb: 3 }}>
          {shownWrappedYears.map((year, index) => (
            <Button
              key={year}
              component={Link}
              to={`/clubs/${club.id}/wrapped/${year}${memberId ? `?member=${memberId}` : ''}`}
              variant={index === 0 ? 'contained' : 'outlined'}
              startIcon={index === 0 && <AutoAwesomeIcon />}
              aria-label={`${wrappedOwner}${year} Wrapped`}
            >
              {index === 0 ? `${wrappedOwner}${year} Wrapped` : year}
            </Button>
          ))}
        </Stack>
      )}
      <AsyncState loading={loading} error={error}>
        {stats && (
          <Stack spacing={3}>
            {memberId && stats.movieCount === 0 && (
              <Typography color="text.secondary">No rated movies for {memberName} in this period.</Typography>
            )}
            {memberId && stats.movieCount > 0 && (
              <Typography variant="body2" color="text.secondary">
                {`Counts like 3/10 mean ${memberName} picked 3 of the 10 movies they rated${includeUnrated ? ' or plan to watch' : ''}. Quality ratings and reactions are ${memberName}'s own, for everything they rated.`}
              </Typography>
            )}
            <DurationStatsCard
              movieCount={stats.movieCount}
              totalRuntimeMinutes={stats.totalRuntimeMinutes}
              averageRuntimeMinutes={stats.averageRuntimeMinutes}
              longestMovies={stats.longestMovies}
              shortestMovies={stats.shortestMovies}
              club={club}
              chosenBy={memberName}
              chosenRuntimeMinutes={stats.chosenRuntimeMinutes}
            />

            <GenreComparisonView
              clubId={club.id}
              currentLabel={period.label}
              currentYear={period.mode === 'year' ? period.year : undefined}
              currentBuckets={stats.genreCounts}
              availableYears={years ?? []}
              memberId={memberId}
              includeUnrated={includeUnrated}
              selectedChooser={selectedChooser}
            />

            <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 3 }}>
              <WorldMapCard
                buckets={stats.countryCounts}
                emptyMessage="No countries to show for this period."
                selectedChooser={selectedChooser}
              />
            </Box>

            <TimelineCard
              buckets={stats.releaseYearBuckets}
              emptyMessage="No release years to show for this period."
              club={club}
              selectedChooser={selectedChooser}
            />

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
                gap: 3,
              }}
            >
              <CategoryDistributionCard
                title="Quality ratings"
                buckets={stats.qualityDistribution}
                emojiByLabel={emojisOf('QUALITY')}
                memberFiltered={memberId !== null}
                emptyMessage="No quality ratings for this period."
              />
              <CategoryDistributionCard
                title="Reactions"
                buckets={stats.sentimentDistribution}
                emojiByLabel={emojisOf('SENTIMENT')}
                memberFiltered={memberId !== null}
                emptyMessage="No reactions for this period."
              />
            </Box>

            <CategoryDistributionCard
              title="IMDb ratings"
              buckets={stats.imdbBuckets}
              mutedLabels={['No IMDb rating']}
              hideMutedCounts
              selectedChooser={selectedChooser}
              emptyMessage="No IMDb ratings for this period."
              footer={<ImdbSummary stats={stats} club={club} />}
            />

            {!memberId && <UnanimousPicksBanner picks={stats.unanimousTopPicks} club={club} />}

            <Box>
              <Typography variant="h6" gutterBottom>
                {memberId ? 'Member profile' : 'Member profiles'}
              </Typography>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: {
                    xs: 'minmax(0, 1fr)',
                    sm: 'repeat(2, minmax(0, 1fr))',
                    md: 'repeat(3, minmax(0, 1fr))',
                  },
                  gap: 2,
                }}
              >
                {stats.memberProfiles.map((profile) => (
                  <MemberProfileCard key={profile.memberId} profile={profile} club={club} clubId={club.id} />
                ))}
              </Box>
            </Box>
          </Stack>
        )}
      </AsyncState>
    </Box>
  )
}
