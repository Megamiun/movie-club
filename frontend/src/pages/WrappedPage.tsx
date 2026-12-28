import '@fontsource/anton/latin.css'
import { Box, Button } from '@mui/material'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { clubsApi } from '../api/clubs'
import type { WrappedStats } from '../api/types'
import { wrappedApi } from '../api/wrapped'
import { useAuth } from '../auth/useAuth'
import { Backdrop } from '../components/wrapped/Backdrop'
import { buildScenes } from '../components/wrapped/buildScenes'
import { MemberSwitcher } from '../components/wrapped/MemberSwitcher'
import { saveStoryPdf } from '../components/wrapped/saveStoryPdf'
import { ClosingScene } from '../components/wrapped/scenes/ClosingScene'
import { createStory, toPerson, type StoryScene } from '../components/wrapped/story'
import { LoadingSpinner, StoryLoader } from '../components/wrapped/StoryLoader'
import { StoryPlayer } from '../components/wrapped/StoryPlayer'
import { UnratedGate } from '../components/wrapped/UnratedGate'
import { YearSwitcher } from '../components/wrapped/YearSwitcher'
import { useAsync } from '../hooks/useAsync'
import { visibleRatingMembers } from '../utils/members'
import { needsTranslations } from '../utils/title'
import { fetchTranslations } from '../utils/translationsCache'

const MIN_MOVIES = 5

function Message({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ position: 'fixed', inset: 0, color: '#fff', zIndex: 'modal' }}>
      <Backdrop colors={['#7c5cff', '#ff5c8a']} />
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          p: 4,
          display: 'flex',
          flexDirection: 'column',
          gap: 3,
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          fontSize: 18,
        }}
      >
        {children}
      </Box>
    </Box>
  )
}

export function WrappedPage() {
  const params = useParams<{ clubId: string; year: string }>()
  const clubId = params.clubId!
  const year = Number(params.year)
  const { member } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const [startedFor, setStartedFor] = useState<string | null>(null)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [run, setRun] = useState(0)
  const [translated, setTranslated] = useState<WrappedStats | null>(null)

  const { data: shared, error: sharedError } = useAsync(async () => {
    const [club, scales, years] = await Promise.all([
      clubsApi.get(clubId),
      clubsApi.getRatingScales(clubId),
      wrappedApi.listYears(clubId),
    ])
    return { club, scales, years }
  }, [clubId])
  const openable = shared ? visibleRatingMembers(shared.club.members, member !== null) : []
  const requestedId = searchParams.get('member')
  const memberId = requestedId ?? member?.id ?? openable[0]?.memberId ?? null
  const { data: own, error: ownError } = useAsync(
    async () => (memberId ? { memberId, year, stats: await wrappedApi.get(clubId, year, memberId) } : null),
    [clubId, year, memberId],
  )
  const nobodyToShow = shared !== null && memberId === null ? 'There is no Wrapped to show in this club' : null
  const error = sharedError ?? ownError ?? nobodyToShow

  // The address says whose Wrapped it is, so that it opens the same one for whoever gets the link.
  useEffect(() => {
    if (!requestedId && memberId) setSearchParams({ member: memberId }, { replace: true })
  }, [requestedId, memberId, setSearchParams])

  useEffect(() => {
    if (!shared || !own) return
    let cancelled = false
    const pending = own.stats.movies.filter((movie) => needsTranslations(movie, shared.club))
    Promise.allSettled(pending.map((movie) => fetchTranslations('movie', movie.id))).then(() => {
      if (!cancelled) setTranslated(own.stats)
    })
    return () => {
      cancelled = true
    }
  }, [shared, own])

  // `useAsync` keeps the previous member's data while the next one's loads.
  const isCurrent = own?.memberId === memberId && own.year === year
  const story = useMemo(
    () =>
      shared && own && isCurrent && translated === own.stats
        ? createStory(shared.club, shared.scales, own.stats, own.year, own.memberId)
        : null,
    [shared, own, isCurrent, translated],
  )

  const close = () => navigate(`/clubs/${clubId}/dashboard`)
  const showYear = (other: number) =>
    navigate(`/clubs/${clubId}/wrapped/${other}?member=${memberId}`, { replace: true })
  const showMember = (id: string) => setSearchParams({ member: id }, { replace: true })

  const people = openable.map((m) => toPerson(m, m.memberId))
  const me = people.find((person) => person.id === memberId)
  const scenes = useMemo(() => (story ? buildScenes(story) : []), [story])

  if (error) {
    return (
      <Message>
        {error}
        {!member && (
          <Button variant="contained" component={Link} to="/login" state={{ from: location }}>
            Log in
          </Button>
        )}
        <Button variant={member ? 'contained' : 'text'} color={member ? 'primary' : 'inherit'} onClick={close}>
          Back to the club
        </Button>
      </Message>
    )
  }
  if (story && story.stats.totals.movieCount < MIN_MOVIES) {
    return (
      <Message>
        {story.me.firstName} rated too few films in {year} for a Wrapped.
        <Button variant="contained" onClick={close}>
          Back to the club
        </Button>
      </Message>
    )
  }

  const storyKey = `${clubId}-${year}-${memberId}`
  const asksForRatings =
    story !== null && memberId === member?.id && story.stats.unratedMovieIds.length > 0 && startedFor !== storyKey
  const loading = !story || loadedFor !== storyKey || asksForRatings

  const label = me ? `${me.firstName}'s ${year} Wrapped` : `${year} Wrapped`
  const colors: [string, string] = [me?.color ?? '#ff5c8a', '#7c5cff']
  const closing: StoryScene[] = story
    ? [
        {
          id: 'closing',
          duration: null,
          entrance: 'fade',
          colors,
          content: (
            <ClosingScene
              story={story}
              others={people.filter((person) => person.id !== memberId)}
              otherYears={shared?.years.filter((other) => other !== year) ?? []}
              onReplay={() => setRun((r) => r + 1)}
              onSave={(onProgress) => saveStoryPdf(scenes, label, onProgress)}
              onOpen={showMember}
              onOpenYear={showYear}
            />
          ),
        },
      ]
    : []
  const allScenes = [...scenes, ...closing]
  const standIn: StoryScene = {
    id: 'loading',
    duration: null,
    entrance: 'fade',
    colors,
    content:
      story && loadedFor !== storyKey ? (
        <StoryLoader key={storyKey} scenes={allScenes} onReady={() => setLoadedFor(storyKey)} />
      ) : (
        <LoadingSpinner />
      ),
  }

  return (
    <>
      <div inert={asksForRatings}>
        <StoryPlayer
          storyId={loading ? 'loading' : `${storyKey}-${run}`}
          scenes={loading ? [standIn] : allScenes}
          loading={loading}
          label={label}
          footer={shared ? `${shared.club.name} · ${year}` : ''}
          aside={
            shared && (
              <>
                <MemberSwitcher people={people} selectedId={memberId} onSelect={showMember} />
                {shared.years.length > 1 && <YearSwitcher years={shared.years} selected={year} onSelect={showYear} />}
              </>
            )
          }
          onClose={close}
        />
      </div>
      {asksForRatings && <UnratedGate story={story} onStart={() => setStartedFor(storyKey)} onClose={close} />}
    </>
  )
}
