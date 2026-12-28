import '@fontsource/anton/latin.css'
import { Box, Button, CircularProgress } from '@mui/material'
import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { clubsApi } from '../api/clubs'
import { wrappedApi } from '../api/wrapped'
import { useAuth } from '../auth/useAuth'
import { Backdrop } from '../components/wrapped/Backdrop'
import { buildScenes } from '../components/wrapped/buildScenes'
import { MemberSwitcher } from '../components/wrapped/MemberSwitcher'
import { saveStoryPdf } from '../components/wrapped/saveStoryPdf'
import { ClosingScene } from '../components/wrapped/scenes/ClosingScene'
import { createStory, type StoryScene } from '../components/wrapped/story'
import { StoryPlayer } from '../components/wrapped/StoryPlayer'
import { UnratedGate } from '../components/wrapped/UnratedGate'
import { YearSwitcher } from '../components/wrapped/YearSwitcher'
import { useAsync } from '../hooks/useAsync'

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
  const [searchParams, setSearchParams] = useSearchParams()
  const memberId = searchParams.get('member') ?? member!.id
  const [startedFor, setStartedFor] = useState<string | null>(null)
  const [run, setRun] = useState(0)

  const { data, error } = useAsync(async () => {
    const [club, scales, stats, years] = await Promise.all([
      clubsApi.get(clubId),
      clubsApi.getRatingScales(clubId),
      wrappedApi.get(clubId, year, memberId),
      wrappedApi.listYears(clubId),
    ])
    return { club, memberId, year, years, story: createStory(club, scales, stats, year, memberId) }
  }, [clubId, year, memberId])

  const close = () => navigate(`/clubs/${clubId}/dashboard`)
  const showYear = (other: number) =>
    navigate(`/clubs/${clubId}/wrapped/${other}?member=${memberId}`, { replace: true })
  const showMember = (id: string) => setSearchParams({ member: id }, { replace: true })

  const people = data ? data.club.members.map((m) => data.story.person(m.memberId)) : []
  const scenes = useMemo(() => (data ? buildScenes(data.story) : []), [data])

  if (error) {
    return (
      <Message>
        {error}
        <Button variant="contained" onClick={close}>
          Back to the club
        </Button>
      </Message>
    )
  }
  // `useAsync` keeps the previous story's data while the next one loads.
  if (!data || data.memberId !== memberId || data.year !== year) {
    return (
      <Message>
        <CircularProgress color="inherit" />
      </Message>
    )
  }

  const { story } = data
  if (story.stats.totals.movieCount < MIN_MOVIES) {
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
  const isOwn = memberId === member!.id
  if (isOwn && story.stats.unratedMovieIds.length > 0 && startedFor !== storyKey) {
    return <UnratedGate story={story} onStart={() => setStartedFor(storyKey)} onClose={close} />
  }

  const label = `${story.me.firstName}'s ${year} Wrapped`
  const closing: StoryScene = {
    id: 'closing',
    duration: null,
    entrance: 'fade',
    colors: [story.me.color, '#7c5cff'],
    content: (
      <ClosingScene
        story={story}
        others={people.filter((person) => person.id !== memberId)}
        otherYears={data.years.filter((other) => other !== year)}
        onReplay={() => setRun((r) => r + 1)}
        onSave={(onProgress) => saveStoryPdf(scenes, label, onProgress)}
        onOpen={showMember}
        onOpenYear={showYear}
      />
    ),
  }

  return (
    <StoryPlayer
      key={`${storyKey}-${run}`}
      scenes={[...scenes, closing]}
      label={label}
      footer={`${story.clubName} · ${year}`}
      aside={
        <>
          <MemberSwitcher people={people} selectedId={memberId} onSelect={showMember} />
          {data.years.length > 1 && <YearSwitcher years={data.years} selected={year} onSelect={showYear} />}
        </>
      }
      onClose={close}
    />
  )
}
