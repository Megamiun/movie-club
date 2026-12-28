import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import type {
  GenreCount,
  OptionCount,
  PersonalityType,
  WrappedRating,
  WrappedSplit,
  WrappedYearSummary,
} from '../../api/types'
import { countryFlag, countryName } from '../../utils/country'
import { BarList } from './details/BarList'
import { CompanionCard } from './details/CompanionCard'
import { MovieList } from './details/MovieList'
import { Face, Figure, Pill } from './details/parts'
import { ScaleLadders } from './details/ScaleLadders'
import { PosterRow } from './details/PosterRow'
import { Hint } from './details/Hint'
import { Section } from './details/Section'
import { ShareStack, StackBar, type StackPart } from './details/ShareStack'
import { MARKER, SplitList, type SplitRow, type SplitSide } from './details/SplitList'
import { YearRows } from './details/YearRows'
import { colorGenre } from './genreColor'
import { moodLine } from './moodLine'
import { CriticsScene } from './scenes/CriticsScene'
import { DirectorScene } from './scenes/DirectorScene'
import { DivideScene } from './scenes/DivideScene'
import { EraScene } from './scenes/EraScene'
import { HeadHeartScene } from './scenes/HeadHeartScene'
import { MatchesScene } from './scenes/MatchesScene'
import { MoodsScene, type MoodStreak } from './scenes/MoodsScene'
import { OpeningScene } from './scenes/OpeningScene'
import { PassportScene } from './scenes/PassportScene'
import { PersonalityScene } from './scenes/PersonalityScene'
import { RankingScene } from './scenes/RankingScene'
import { RatingsScene } from './scenes/RatingsScene'
import { ReceptionScene } from './scenes/ReceptionScene'
import { TasteScene } from './scenes/TasteScene'
import { TimeScene } from './scenes/TimeScene'
import { UnrankedScene } from './scenes/UnrankedScene'
import { WallScene } from './scenes/WallScene'
import { SOFT } from './sharePen'
import { passportStamps } from './stamps'
import type { ShareFilm } from './shareCard'
import type { Story, StoryMovie, StoryPerson, StoryScene } from './story'
import { monthName } from './units'

const VIOLET = '#7c5cff'
const ROSE = '#ff5c8a'
const AMBER = '#ffb84d'
const TEAL = '#3dd6c6'
const BLUE = '#5c8dff'
const IMDB_YELLOW = '#f5c518'

const MIN_STREAK = 3
const MAX_SHARE_POSTERS = 9
const MAX_BUBBLES = 6
/** Enough for a top five and a bottom five. */
const FULL_RANKING = 10
const MUTED_BAR = '#b9b3d6'

/** The line breaks keep every name two lines tall, so that all the cards look alike. */
const PERSONALITIES: Record<PersonalityType, { name: string; description: string }> = {
  ALL_OR_NOTHING: {
    name: 'All or\nNothing',
    description: 'You love it or you are done with it. "It was fine" is not in your vocabulary.',
  },
  YES_OR_NO: {
    name: 'Yes\nor No',
    description: 'You always pick a side, and you rarely need to shout about it.',
  },
  SUPERFAN: {
    name: 'The\nSuperfan',
    description: 'You do not just like films, you adore them. The trophies are running out.',
  },
  ENTHUSIAST: {
    name: 'The\nEnthusiast',
    description: 'Press play and you will find something to like. Every club needs one.',
  },
  TOUGH_CROWD: { name: 'Tough\nCrowd', description: 'Your applause has to be earned, and few films manage it.' },
  HEAD_OVER_HEART: {
    name: 'Two\nMinds',
    description: 'How good it was and how it made you feel are two separate verdicts.',
  },
  DIPLOMAT: {
    name: 'The\nDiplomat',
    description: 'Never too high, never too low. You save the big words for special occasions.',
  },
  FAIR_JUDGE: { name: 'The\nFair Judge', description: 'You use the whole scale, and you mean every step of it.' },
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

const EITHER = new Intl.ListFormat('en', { type: 'disjunction' })

const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`

const runtime = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`

/** Films for a share image, without the ones the year has no answer for. */
const films = (...items: { eyebrow: string; movie: StoryMovie | undefined; figure?: string }[]): ShareFilm[] =>
  items.flatMap(({ movie, ...item }) => (movie ? [{ ...item, movie }] : []))

const mostUsed = (options: OptionCount[]): OptionCount | undefined =>
  options.reduce<OptionCount | undefined>((best, item) => (item.count > (best?.count ?? 0) ? item : best), undefined)

/** The story in order. Any scene the year has no data for is left out. */
export function buildScenes(story: Story): StoryScene[] {
  const { stats, me, year } = story
  const { totals } = stats
  const movie = (id: string | undefined) => (id === undefined ? undefined : story.movie(id))
  const describe = (rating: WrappedRating) =>
    [rating.qualityOptionId, rating.sentimentOptionId].flatMap((id) => story.option(id)?.label ?? []).join(', ')
  const badges = (rating: WrappedRating) => [
    story.option(rating.qualityOptionId),
    story.option(rating.sentimentOptionId),
  ]
  /** 0 for the worst option of each scale the member used, 1 for the best. */
  const scoreOf = (rating: WrappedRating) => {
    const scores = [
      { counts: stats.ratingHabits.quality, id: rating.qualityOptionId },
      { counts: stats.ratingHabits.sentiment, id: rating.sentimentOptionId },
    ].flatMap(({ counts, id }) => {
      const index = counts.findIndex((item) => item.optionId === id)
      return index < 0 ? [] : [counts.length > 1 ? 1 - index / (counts.length - 1) : 1]
    })
    return scores.reduce((sum, score) => sum + score, 0) / Math.max(1, scores.length)
  }
  const sideOf = (person: StoryPerson, rating: WrappedRating): SplitSide => ({
    name: person.firstName,
    color: person.color,
    score: scoreOf(rating),
    marker: <Face person={person} size={MARKER} />,
    verdict: badges(rating).map((option, index) => <Pill key={index} option={option} />),
  })
  const emojisOf = (rating: WrappedRating) => badges(rating).flatMap((option) => option?.emoji ?? [])
  const partsOf = (counts: OptionCount[]): StackPart[] =>
    counts.map(({ optionId, count }) => {
      const option = story.option(optionId)
      return { icon: option?.emoji ?? undefined, label: option?.label ?? '', count, color: option?.color ?? MUTED_BAR }
    })
  const ratingNote = (item: StoryMovie) => describe(story.rating(item.id))
  const pastYears = stats.history.toReversed()
  /** A line for each earlier year that has something to say, newest first. */
  const yearByYear = (title: string, contentOf: (past: WrappedYearSummary) => ReactNode) => {
    const rows = pastYears.flatMap((past) => {
      const content = contentOf(past)
      return content ? [{ year: past.year, content }] : []
    })
    return (
      rows.length > 0 && (
        <Section title={title}>
          <YearRows rows={rows} />
        </Section>
      )
    )
  }
  /** One film from each earlier year, newest first, and a scolding for the years without a ranking. */
  const filmByYear = (title: string, idOf: (past: WrappedYearSummary) => string | undefined) => {
    const rows = pastYears.flatMap((past) => {
      const item = movie(idOf(past))
      return item ? [{ movie: item, note: String(past.year) }] : []
    })
    const unranked = pastYears.filter((past) => !past.topMovieId).map((past) => String(past.year))
    return (
      rows.length + unranked.length > 0 && (
        <Section title={title}>
          {rows.length > 0 && <MovieList rows={rows} />}
          {unranked.length > 0 && (
            <div>
              You ranked nothing from {EITHER.format(unranked)}.<Box sx={{ fontWeight: 700 }}>Shame on you!</Box>
            </div>
          )}
        </Section>
      )
    )
  }
  const scenes: StoryScene[] = []

  scenes.push({
    id: 'opening',
    duration: 13000,
    entrance: 'fade',
    colors: [me.color, VIOLET],
    content: <OpeningScene story={story} />,
    share: {
      kicker: `${me.firstName}'s year in ${story.clubName}`,
      headline: String(year),
      summary: `${plural(totals.movieCount, 'film')} watched`,
      blocks: [],
      backdrop: { kind: 'collage', posterUrls: story.posterUrls },
    },
  })

  const hours = Math.floor(totals.runtimeMinutes / 60)
  const days = (totals.runtimeMinutes / 1440).toFixed(1)
  const longest = movie(totals.longestMovieId)
  const shortest = movie(totals.shortestMovieId)
  const years = [{ year, movieCount: totals.movieCount, runtimeMinutes: totals.runtimeMinutes }, ...pastYears]
  scenes.push({
    id: 'time',
    duration: 20000,
    entrance: 'iris',
    colors: [VIOLET, me.color],
    content: <TimeScene story={story} />,
    details: {
      title: 'The numbers',
      content: (
        <>
          {years.length > 1 && (
            <>
              <BarList
                rows={years.map((item) => ({
                  label: String(item.year),
                  note: `${Math.floor(item.runtimeMinutes / 60)} hours`,
                  color: item.year === year ? me.color : MUTED_BAR,
                  value: plural(item.movieCount, 'film'),
                  share: item.movieCount / Math.max(...years.map((other) => other.movieCount)),
                }))}
              />
              <Figure value={String(years.reduce((sum, item) => sum + item.movieCount, 0))}>
                films since {years[years.length - 1].year}
              </Figure>
            </>
          )}
          {totals.busiestMonth && totals.busiestMonthCount && (
            <Figure value={monthName(totals.busiestMonth)}>
              was your busiest month, with {plural(totals.busiestMonthCount, 'film')}
            </Figure>
          )}
          <MovieList
            rows={[
              ...(longest ? [{ movie: longest, note: `Longest, ${runtime(longest.runtimeMinutes ?? 0)}` }] : []),
              ...(shortest && shortest.id !== longest?.id
                ? [{ movie: shortest, note: `Shortest, ${runtime(shortest.runtimeMinutes ?? 0)}` }]
                : []),
            ]}
          />
        </>
      ),
    },
    share: {
      kicker: 'This year I watched',
      headline: plural(totals.movieCount, 'film'),
      summary: `${hours} hours, ${days} days without a break`,
      blocks: [
        {
          kind: 'stats',
          stats: [
            { figure: String(hours), label: 'hours' },
            { figure: days, label: 'days without a break' },
          ],
        },
        ...(longest && shortest && longest.id !== shortest.id
          ? [
              {
                kind: 'films' as const,
                films: films(
                  { eyebrow: 'Shortest', movie: shortest, figure: runtime(shortest.runtimeMinutes ?? 0) },
                  { eyebrow: 'Longest', movie: longest, figure: runtime(longest.runtimeMinutes ?? 0) },
                ),
              },
            ]
          : []),
      ],
    },
  })

  const scales = [
    {
      id: 'quality' as const,
      kicker: 'Your go-to verdict',
      shareKicker: 'My go-to verdict',
      counts: stats.ratingHabits.quality,
      color: AMBER,
      optionKey: 'qualityOptionId' as const,
    },
    {
      id: 'sentiment' as const,
      kicker: 'And how films usually left you',
      shareKicker: 'How films usually left me',
      counts: stats.ratingHabits.sentiment,
      color: ROSE,
      optionKey: 'sentimentOptionId' as const,
    },
  ]
  scales.forEach(({ id, kicker, shareKicker, counts, color, optionKey }, index) => {
    const favorite = mostUsed(counts)
    if (!favorite) return
    const total = counts.reduce((sum, item) => sum + item.count, 0)
    const label = story.option(favorite.optionId)?.label ?? ''
    scenes.push({
      id,
      duration: 14000,
      entrance: index === 0 ? 'rise' : 'wipe',
      colors: [color, me.color],
      content: <RatingsScene story={story} kicker={kicker} counts={counts} favorite={favorite} />,
      details: {
        title: 'Share of your films',
        content: (
          <>
            <ShareStack parts={partsOf(counts)} />
            {yearByYear('Earlier years', (past) => (
              <StackBar parts={partsOf(past[id])} height={18} />
            ))}
            <Section title="Film by film">
              {counts
                .filter((item) => item.count > 0)
                .map(({ optionId }) => (
                  <Box key={optionId} sx={{ display: 'grid', justifyItems: 'start', gap: 0.75 }}>
                    <Pill option={story.option(optionId)} />
                    <PosterRow
                      note={ratingNote}
                      movies={stats.watched
                        .filter(({ rating }) => rating[optionKey] === optionId)
                        .map((item) => story.movie(item.movieId))}
                    />
                  </Box>
                ))}
            </Section>
          </>
        ),
      },
      share: {
        kicker: shareKicker,
        headline: label,
        summary: `${favorite.count} of ${total} films`,
        blocks: [
          {
            kind: 'bars',
            bars: counts.map(({ optionId, count }) => {
              const option = story.option(optionId)
              return {
                emoji: option?.emoji ?? undefined,
                label: option?.label ?? '',
                count,
                color: option?.color ?? MUTED_BAR,
                focus: optionId === favorite.optionId,
              }
            }),
          },
          { kind: 'text', text: `${percent(favorite.count, total)} of my films` },
        ],
      },
    })
  })

  if (stats.moods) {
    const { months } = stats.moods
    const { best, worst } = moodLine(stats.moods)
    const streak = streakOf(story)
    scenes.push({
      id: 'moods',
      duration: 20000,
      entrance: 'wipe',
      colors: [me.color, BLUE],
      content: <MoodsScene story={story} moods={stats.moods} streak={streak} />,
      details: {
        title: 'Your mood, month by month',
        content: (
          <BarList
            rows={months.map((mood) => ({
              label: monthName(mood.month),
              note: plural(mood.movieCount, 'film'),
              value: `${Math.round(mood.averageScore * 100)}%`,
              share: mood.averageScore,
              color: mood.month === best.month ? me.color : mood.month === worst.month ? '#ffffff' : `${me.color}80`,
              extra: (
                <PosterRow
                  note={ratingNote}
                  movies={stats.watched
                    .filter((item) => item.month === mood.month)
                    .map((item) => story.movie(item.movieId))}
                />
              ),
            }))}
          />
        ),
      },
      share: {
        kicker: 'My highs and lows at the movies',
        headline: null,
        summary: `Unhappiest: ${monthName(worst.month)}. Happiest: ${monthName(best.month)}`,
        blocks: [
          {
            kind: 'stats',
            stats: [
              { figure: monthName(worst.month).toUpperCase(), label: 'Unhappiest', color: SOFT },
              { figure: monthName(best.month).toUpperCase(), label: 'Happiest', color: me.color },
            ],
          },
          { kind: 'mood', moods: stats.moods, color: me.color },
          ...(streak ? [{ kind: 'streak' as const, streak }] : []),
        ],
      },
    })
  }

  const allGenres = stats.taste?.genres ?? []
  const taste = stats.taste && { ...stats.taste, genres: allGenres.slice(0, MAX_BUBBLES) }
  if (taste && taste.genres.length > 0) {
    const signature = taste.signatureGenre ?? taste.genres[0]
    scenes.push({
      id: 'taste',
      duration: 15000,
      entrance: 'zoom',
      colors: [ROSE, me.color],
      content: <TasteScene story={story} taste={taste} />,
      details: {
        title: 'Who picks your genres',
        content: (
          <>
            <BarList
              rows={allGenres.map((genre) => ({
                label: genre.label,
                note: leanNote(story, genre),
                value: String(genre.count),
                share: genre.count / allGenres[0].count,
                color: colorGenre(story, genre).fill,
              }))}
            />
            {yearByYear('Your genre in earlier years', (past) => past.signatureGenre)}
          </>
        ),
      },
      share: {
        kicker: 'Nobody in the club picks this like I do',
        headline: signature.label,
        summary: `${signature.count} of the ${taste.pickCount} films I picked`,
        blocks: [
          { kind: 'text', text: `${signature.count} of the ${taste.pickCount} films I picked` },
          {
            kind: 'bubbles',
            signature: colorGenre(story, signature),
            others: taste.genres
              .filter((genre) => genre.label !== signature.label)
              .map((genre) => colorGenre(story, genre)),
          },
        ],
      },
    })
  }

  if (stats.era) {
    const { era } = stats
    const milestones = era.milestoneIds.map(story.movie)
    const oldest = milestones[0]
    const newest = milestones[milestones.length - 1]
    scenes.push({
      id: 'era',
      duration: 16000,
      entrance: 'iris',
      colors: [AMBER, VIOLET],
      content: <EraScene story={story} era={era} />,
      details: {
        title: 'Your picks by decade',
        content: (
          <>
            <BarList
              rows={era.decades.map(({ label, count }) => ({
                label: `${label}s`,
                value: String(count),
                share: count / Math.max(...era.decades.map((decade) => decade.count)),
                color: AMBER,
              }))}
            />
            <MovieList
              rows={[
                { movie: oldest, note: `Oldest, ${oldest.year}` },
                ...(newest.id === oldest.id ? [] : [{ movie: newest, note: `Newest, ${newest.year}` }]),
              ]}
            />
            {yearByYear(
              'Your average pick in earlier years',
              (past) => past.averagePickYear && `From ${past.averagePickYear}`,
            )}
          </>
        ),
      },
      share: {
        kicker: 'Set the time machine. My average pick is from',
        headline: String(era.averageYear),
        summary: `From ${oldest.year} to ${newest.year}`,
        blocks: [
          { kind: 'timeline', movies: milestones },
          ...(milestones.length > 2
            ? [
                {
                  kind: 'text' as const,
                  lead: 'Half of my picks are from',
                  text: `${milestones[Math.floor(milestones.length / 2)].year} or later`,
                },
              ]
            : []),
        ],
      },
    })
  }

  if (stats.passport && stats.passport.countries.length > 1) {
    const { countries, newCountries } = stats.passport
    scenes.push({
      id: 'passport',
      duration: 16000,
      entrance: 'curtain',
      colors: [TEAL, BLUE],
      content: <PassportScene story={story} passport={stats.passport} />,
      details: {
        title: 'Every country',
        content: (
          <>
            <BarList
              rows={countries.map(({ label, count }) => {
                const isNew = newCountries.includes(label)
                return {
                  icon: countryFlag(label),
                  label: countryName(label),
                  note: isNew ? 'First visit' : undefined,
                  value: String(count),
                  share: count / countries[0].count,
                  color: isNew ? me.color : TEAL,
                }
              })}
            />
            {yearByYear(
              'Earlier years',
              (past) =>
                past.countries.length > 0 && (
                  <>
                    {past.countries.length} {past.countries.length === 1 ? 'country' : 'countries'}
                    <Box sx={{ fontSize: 20, lineHeight: 1.3 }}>
                      {past.countries.map(({ label, count }) => (
                        <Hint key={label} title={`${countryName(label)}: ${plural(count, 'film')}`}>
                          <Box component="span" role="img" sx={{ display: 'inline-block', mr: 0.75 }}>
                            {countryFlag(label)}
                          </Box>
                        </Hint>
                      ))}
                    </Box>
                  </>
                ),
            )}
          </>
        ),
      },
      share: {
        kicker: 'This year I travelled to',
        headline: plural(countries.length, 'country').replace('countrys', 'countries').replace(' ', '\n'),
        summary: newCountries.length > 0 ? `For the first time: ${newCountries.map(countryName).join(', ')}` : '',
        blocks: [
          { kind: 'stamps', stamps: passportStamps(stats.passport), color: me.color },
          ...(newCountries.length > 0
            ? [{ kind: 'text' as const, lead: 'For the first time', text: newCountries.map(countryName).join(', ') }]
            : []),
        ],
      },
    })
  }

  if (stats.director) {
    const { director } = stats
    const movies = director.movieIds.map(story.movie)
    scenes.push({
      id: 'director',
      duration: 14000,
      entrance: 'curtain',
      colors: [VIOLET, TEAL],
      backdropUrl: movies[0].posterUrl,
      content: <DirectorScene story={story} director={director} />,
      details: {
        title: `${director.name}, best first`,
        content: (
          <>
            <MovieList
              rows={movies.map((item, index) => ({ movie: item, position: index + 1, note: item.year?.toString() }))}
            />
            {director.earlierMovieIds.length > 0 && (
              <Section title="Watched in earlier years">
                <MovieList
                  rows={director.earlierMovieIds
                    .map(story.movie)
                    .map((item) => ({ movie: item, note: item.year?.toString() }))}
                />
              </Section>
            )}
            {yearByYear(
              'Your director in earlier years',
              (past) =>
                past.directorName && (
                  <>
                    <strong>{past.directorName}</strong>
                    <Box sx={{ fontSize: 12, opacity: 0.65 }}>{plural(past.directorMovieCount ?? 0, 'film')}</Box>
                  </>
                ),
            )}
          </>
        ),
      },
      share: {
        kicker: 'My director of the year',
        headline: director.name,
        summary: `${movies.length} films`,
        blocks: [
          { kind: 'spread', movies },
          { kind: 'text', lead: `${movies.length} films, and my favorite was`, text: movies[0].title },
        ],
      },
    })
  }

  const target = movie(stats.headVsHeartMovieId)
  if (target) {
    const rating = story.rating(target.id)
    const quality = stats.ratingHabits.quality.findIndex((item) => item.optionId === rating.qualityOptionId)
    const sentiment = stats.ratingHabits.sentiment.findIndex((item) => item.optionId === rating.sentimentOptionId)
    const headline = quality < sentiment ? 'Brilliant.\nNever again.' : 'Guilty\npleasure'
    scenes.push({
      id: 'head-heart',
      duration: 15000,
      entrance: 'wipe',
      colors: [BLUE, ROSE],
      backdropUrl: target.posterUrl,
      content: <HeadHeartScene story={story} movie={target} headline={headline} />,
      details: {
        title: 'Head vs heart',
        content: (
          <>
            <MovieList rows={[{ movie: target, note: target.year?.toString() }]} />
            <ScaleLadders
              ladders={[
                {
                  title: 'Head',
                  options: stats.ratingHabits.quality.map((item) => story.option(item.optionId)),
                  chosenId: rating.qualityOptionId,
                },
                {
                  title: 'Heart',
                  options: stats.ratingHabits.sentiment.map((item) => story.option(item.optionId)),
                  chosenId: rating.sentimentOptionId,
                },
              ]}
            />
          </>
        ),
      },
      share: {
        kicker: target.title,
        headline,
        summary: `Head and heart said: ${describe(rating)}`,
        blocks: [
          { kind: 'split', movie: target },
          {
            kind: 'sides',
            sides: [
              { label: 'My head said', badges: [story.option(rating.qualityOptionId)] },
              { label: 'My heart said', badges: [story.option(rating.sentimentOptionId)] },
            ],
          },
        ],
      },
    })
  }

  const verdicts = [
    { label: 'You stood up for', shareLabel: 'I stood up for', movie: movie(stats.championedMovieId) },
    { label: 'You were not impressed by', shareLabel: 'I was not impressed by', movie: movie(stats.dismissedMovieId) },
  ].filter(
    (verdict): verdict is { label: string; shareLabel: string; movie: StoryMovie } => verdict.movie !== undefined,
  )
  if (verdicts.length > 0) {
    scenes.push({
      id: 'critics',
      duration: 15000,
      entrance: 'rise',
      colors: [AMBER, ROSE],
      content: <CriticsScene story={story} verdicts={verdicts} />,
      details: {
        title: 'You vs IMDb',
        content: (
          <SplitList
            rows={verdicts.map(({ movie: item }) => ({
              movie: item,
              sides: [sideOf(me, story.rating(item.id)), imdbSide(item.imdbRating ?? 0)],
            }))}
          />
        ),
      },
      share: {
        kicker: 'IMDb had its say. I disagreed.',
        headline: 'Me vs the world',
        summary: verdicts.map(({ movie: item }) => `${item.title}: ${ratingNote(item)}`).join('. '),
        blocks: [
          {
            kind: verdicts.length > 1 ? 'verdicts' : 'films',
            films: verdicts.map(({ shareLabel, movie: item }) => ({
              eyebrow: shareLabel,
              movie: item,
              figure: `IMDb ${item.imdbRating?.toFixed(1)}`,
              badges: badges(story.rating(item.id)),
            })),
          },
        ],
      },
    })
  }

  const closest = stats.companions[0]
  if (closest && closest.ownPicksRated > 0) {
    const them = story.person(closest.memberId)
    const hit = movie(stats.hitMovieId)
    const flop = movie(stats.flopMovieId)
    scenes.push({
      id: 'reception',
      duration: 17000,
      entrance: 'iris',
      colors: [me.color, them.color],
      content: <ReceptionScene story={story} companion={closest} />,
      details: {
        title: 'How picks landed',
        content: (
          <>
            {stats.companions.map((companion) => (
              <CompanionCard
                key={companion.memberId}
                me={me}
                them={story.person(companion.memberId)}
                companion={companion}
              />
            ))}
            <MovieList
              rows={[
                ...(hit ? [{ movie: hit, note: 'Your biggest hit' }] : []),
                ...(flop ? [{ movie: flop, note: 'Your biggest flop' }] : []),
              ]}
            />
          </>
        ),
      },
      share: {
        kicker: 'Popcorn or tomatoes?',
        headline: 'Did my picks land?',
        summary: `${them.firstName} liked ${closest.ownPicksLiked} of my ${closest.ownPicksRated} picks`,
        blocks: [
          {
            kind: 'sides',
            sides: [
              {
                person: them,
                share: closest.ownPicksLiked / closest.ownPicksRated,
                figure: percent(closest.ownPicksLiked, closest.ownPicksRated),
                label: `liked ${closest.ownPicksLiked}\nof my ${closest.ownPicksRated}`,
              },
              ...(closest.theirPicksRated > 0
                ? [
                    {
                      person: me,
                      share: closest.theirPicksLiked / closest.theirPicksRated,
                      figure: percent(closest.theirPicksLiked, closest.theirPicksRated),
                      label: `liked ${closest.theirPicksLiked}\nof ${them.firstName}'s ${closest.theirPicksRated}`,
                    },
                  ]
                : []),
            ],
          },
          ...(hit || flop
            ? [
                {
                  kind: 'films' as const,
                  films: films({ eyebrow: 'My biggest hit', movie: hit }, { eyebrow: 'My biggest flop', movie: flop }),
                },
              ]
            : []),
        ],
      },
    })
  }

  const splitRow = (item: WrappedSplit): SplitRow => ({
    movie: story.movie(item.movieId),
    sides: [sideOf(me, item.ownRating), sideOf(story.person(item.companionId), item.companionRating)],
  })
  const pastSplits = pastYears.flatMap((past) =>
    past.widestSplit ? [{ ...splitRow(past.widestSplit), note: String(past.year) }] : [],
  )
  splitsToShow(story).forEach((split, index) => {
    const target = story.movie(split.movieId)
    const them = story.person(split.companionId)
    const shareTwist = twistFor(story, split, 'I')
    scenes.push({
      id: `divide-${index + 1}`,
      duration: 17000,
      entrance: index === 0 ? 'zoom' : 'wipe',
      colors: [me.color, them.color],
      backdropUrl: target.posterUrl,
      content: (
        <DivideScene
          story={story}
          split={split}
          kicker={index === 0 ? 'One film tore the club apart' : 'And then there was'}
          twist={twistFor(story, split, 'You')}
        />
      ),
      details: {
        title: 'Your widest splits',
        content: (
          <>
            <SplitList
              rows={stats.splits.map((item) => ({ ...splitRow(item), focus: item.movieId === split.movieId }))}
            />
            {pastSplits.length > 0 && (
              <Section title="Widest in earlier years">
                <SplitList rows={pastSplits} />
              </Section>
            )}
          </>
        ),
      },
      share: {
        kicker: 'The great divide',
        headline: target.title,
        summary: `${me.firstName}: ${describe(split.ownRating)}. ${them.firstName}: ${describe(split.companionRating)}`,
        blocks: [
          { kind: 'posters', movies: [target] },
          {
            kind: 'sides',
            sides: [
              { person: me, label: me.firstName, badges: badges(split.ownRating) },
              { person: them, label: them.firstName, badges: badges(split.companionRating) },
            ],
          },
          { kind: 'text', text: shareTwist ?? '', minLines: 2 },
        ],
        backdrop: { kind: 'crack', hasClosingLine: shareTwist !== undefined },
      },
    })
  })

  if (stats.perfectMatchIds.length > 0) {
    const movies = stats.perfectMatchIds.map(story.movie)
    const other = stats.companions.length === 1 ? story.person(stats.companions[0].memberId) : undefined
    const kicker = other ? `But you and ${other.firstName} will always have` : 'But the whole club agreed on'
    scenes.push({
      id: 'matches',
      duration: 15000,
      entrance: 'iris',
      colors: [other?.color ?? TEAL, me.color],
      content: <MatchesScene story={story} other={other} kicker={kicker} />,
      details: {
        title: 'Top marks from everyone',
        content: (
          <>
            <MovieList rows={movies.map((item) => ({ movie: item, note: item.year?.toString() }))} />
            {yearByYear(
              'Earlier years',
              (past) => past.perfectMatchIds.length > 0 && <PosterRow movies={past.perfectMatchIds.map(story.movie)} />,
            )}
          </>
        ),
      },
      share: {
        kicker: other ? `${me.firstName} and ${other.firstName} agree on` : 'The whole club agrees on',
        headline: plural(movies.length, 'perfect match').replace('matchs', 'matches'),
        summary: movies.map((item) => item.title).join(', '),
        blocks: [
          { kind: 'posters', movies: movies.slice(0, MAX_SHARE_POSTERS) },
          { kind: 'text', lead: 'Top marks from everyone', text: 'For quality and for feeling' },
        ],
        backdrop: other && { kind: 'circles', colors: [me.color, other.color] },
      },
    })
  }

  if (stats.personality) {
    const { name, description } = PERSONALITIES[stats.personality.type]
    const { high, middle, low } = stats.personality
    const rated = high + middle + low
    scenes.push({
      id: 'personality',
      duration: 20000,
      entrance: 'fade',
      colors: [me.color, ROSE],
      content: <PersonalityScene story={story} personality={stats.personality} name={name} description={description} />,
      details: {
        title: 'How your reactions add up',
        content: (
          <ShareStack
            parts={[
              { label: 'Liked', count: high, color: me.color },
              { label: 'So-so', count: middle, color: MUTED_BAR },
              { label: 'Disliked', count: low, color: ROSE },
            ]}
          />
        ),
      },
      share: {
        kicker: 'All my ratings add up to a type. Mine is',
        headline: null,
        summary: `${name.replace('\n', ' ')}. ${description}`,
        blocks: [
          {
            kind: 'typeCard',
            person: me,
            name,
            description,
            stats: [
              { figure: percent(high, rated), label: 'liked' },
              { figure: percent(middle, rated), label: 'so-so' },
              { figure: percent(low, rated), label: 'disliked' },
            ],
          },
        ],
      },
    })
  }

  const rankedCount = stats.placedMovieIds.length
  const isShortRanking = rankedCount < FULL_RANKING && rankedCount < totals.movieCount
  const rankedLabel = rankedCount > 0 ? `only ranked ${rankedCount}` : 'ranked none'
  const scolding = isShortRanking
    ? {
        own: { lead: `You ${rankedLabel} of your ${totals.movieCount} films`, text: 'Shame on you!' },
        share: { lead: `I ${rankedLabel} of my ${totals.movieCount} films`, text: 'Shame on me!' },
      }
    : undefined
  if (rankedCount === 0 && scolding) {
    scenes.push({
      id: 'unranked',
      duration: 16000,
      entrance: 'rise',
      colors: [BLUE, me.color],
      content: (
        <UnrankedScene
          story={story}
          kicker={`Your best and your worst of ${year} would be here`}
          scolding={scolding.own}
        />
      ),
      details: pastYears.some((past) => past.topMovieId)
        ? {
            title: 'Your best and worst',
            content: (
              <>
                {filmByYear('Number one in earlier years', (past) => past.topMovieId)}
                {filmByYear('Last place in earlier years', (past) => past.bottomMovieId)}
              </>
            ),
          }
        : undefined,
      share: {
        kicker: `${year} at the movies`,
        headline: 'My best and worst',
        summary: `${scolding.share.lead}. ${scolding.share.text}`,
        blocks: [
          { kind: 'unranked', color: me.color },
          { kind: 'text', ...scolding.share },
        ],
      },
    })
  }

  const ranked = (id: string, position: number) => ({
    position,
    movie: story.movie(id),
    emojis: emojisOf(story.rating(id)),
    badges: badges(story.rating(id)),
  })
  const bottom = stats.bottomMovieIds.map((id, index) => ranked(id, rankedCount - index))
  if (bottom.length > 0) {
    scenes.push({
      id: 'bottom',
      duration: 18000,
      entrance: 'rise',
      colors: [BLUE, me.color],
      backdropUrl: bottom[0].movie.posterUrl,
      content: (
        <RankingScene
          story={story}
          kicker={
            bottom.length > 1 ? `Before the best, your bottom ${bottom.length}` : 'Before the best, your last place'
          }
          entries={bottom}
          scolding={scolding?.own}
        />
      ),
      details: {
        title: bottom.length > 1 ? `Your bottom ${bottom.length}` : 'Your last place',
        content: (
          <>
            <MovieList rows={bottom} />
            {filmByYear('Last place in earlier years', (past) => past.bottomMovieId)}
          </>
        ),
      },
      share: {
        kicker: `${year} at the movies`,
        headline: bottom.length > 1 ? `My bottom ${bottom.length}` : 'My last place',
        summary: bottom.map(({ position, movie: item }) => `${position}: ${item.title}`).join(', '),
        blocks: [
          { kind: 'ranking', entries: bottom, color: me.color },
          ...(scolding ? [{ kind: 'text' as const, ...scolding.share }] : []),
        ],
      },
    })
  }

  const top = stats.topMovieIds.map((id, index) => ranked(id, index + 1))
  // Once is enough, so the top only scolds when there is no bottom before it.
  const hidden = bottom.length > 0
  if (top.length > 0) {
    scenes.push({
      id: 'top',
      duration: 21000,
      entrance: 'curtain',
      colors: [me.color, AMBER],
      backdropUrl: top[0].movie.posterUrl,
      content: (
        <RankingScene
          story={story}
          kicker={`The best of your ${year}`}
          entries={top}
          scolding={scolding && { ...scolding.own, hidden }}
        />
      ),
      details: {
        title: top.length > 1 ? `Your top ${top.length}` : 'Your number one',
        content: (
          <>
            <MovieList rows={top} />
            {filmByYear('Number one in earlier years', (past) => past.topMovieId)}
          </>
        ),
      },
      share: {
        kicker: `${year} at the movies`,
        headline: top.length > 1 ? `My top ${top.length}` : 'My number one',
        summary: top.map(({ position, movie: item }) => `${position}: ${item.title}`).join(', '),
        blocks: [
          { kind: 'ranking', entries: top, color: me.color },
          ...(scolding ? [{ kind: 'text' as const, ...scolding.share, hidden }] : []),
        ],
      },
    })
  }

  if (story.posterUrls.length > 0) {
    scenes.push({
      id: 'wall',
      duration: null,
      ownsTopBar: true,
      entrance: 'zoom',
      colors: [VIOLET, me.color],
      content: <WallScene story={story} />,
      share: {
        kicker: `Every film ${me.firstName} watched in`,
        headline: String(year),
        summary: plural(totals.movieCount, 'film'),
        blocks: [],
        backdrop: { kind: 'wall', posterUrls: story.posterUrls },
      },
    })
  }

  return scenes
}

function imdbSide(rating: number): SplitSide {
  return {
    name: 'IMDb',
    color: IMDB_YELLOW,
    score: rating / 10,
    marker: (
      <Box
        sx={{
          height: MARKER,
          px: 0.75,
          display: 'grid',
          placeItems: 'center',
          borderRadius: 1,
          bgcolor: IMDB_YELLOW,
          color: '#000',
          fontSize: 11,
          fontWeight: 900,
        }}
      >
        IMDb
      </Box>
    ),
    verdict: <Box sx={{ fontWeight: 700 }}>{rating.toFixed(1)}</Box>,
  }
}

/** Says in words what the color of a genre means. */
function leanNote(story: Story, { leaningMemberId, lean }: GenreCount): string {
  if (lean < 0.1) return 'Shared evenly'
  const name = leaningMemberId === story.me.id ? 'you' : story.person(leaningMemberId).firstName
  return lean < 0.4 ? `Leans to ${name}` : `Mostly ${name}`
}

function streakOf({ stats, movie }: Story): MoodStreak | undefined {
  if (!stats.moods) return undefined
  const { streakMovieIds } = stats.moods
  if (streakMovieIds.length < MIN_STREAK) return undefined
  return {
    lead: 'Longest winning streak',
    text: `${streakMovieIds.length} films liked in a row`,
    movies: streakMovieIds.map(movie),
  }
}

/** The widest split, then the widest one that somebody else picked. Without one, the next widest. */
function splitsToShow({ stats, movie }: Story): WrappedSplit[] {
  const pickerOf = (split: WrappedSplit) => movie(split.movieId).chosenById
  const [widest, ...rest] = stats.splits
  if (!widest) return []
  const second = rest.find((split) => pickerOf(split) !== pickerOf(widest)) ?? rest[0]
  return second ? [widest, second] : [widest]
}

/** The best kind of split: somebody turned on their own pick. */
function twistFor(story: Story, split: WrappedSplit, voice: 'You' | 'I'): string | undefined {
  const { chosenById } = story.movie(split.movieId)
  const order = story.stats.ratingHabits.quality.map((item) => item.optionId)
  const own = order.indexOf(split.ownRating.qualityOptionId ?? '')
  const theirs = order.indexOf(split.companionRating.qualityOptionId ?? '')
  if (chosenById === story.me.id) {
    if (voice === 'I') return own > theirs ? 'And I was the\none who picked it!' : 'My pick, by the way'
    return own > theirs ? 'And you were the\none who picked it!' : 'Your pick, by the way'
  }
  if (chosenById !== split.companionId) return undefined
  const name = story.person(split.companionId).firstName
  return theirs > own ? `And ${name} was the\none who picked it!` : `${name}'s pick, by the way`
}
