import type { OptionCount, PersonalityType, WrappedOwnRating, WrappedRating, WrappedSplit } from '../../api/types'
import { countryName } from '../../utils/country'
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
import { WallScene } from './scenes/WallScene'
import { SOFT } from './sharePen'
import { passportStamps } from './stamps'
import type { ShareFilm } from './shareCard'
import type { SceneDetail, Story, StoryMovie, StoryScene } from './story'
import { monthName } from './units'

const VIOLET = '#7c5cff'
const ROSE = '#ff5c8a'
const AMBER = '#ffb84d'
const TEAL = '#3dd6c6'
const BLUE = '#5c8dff'

const MAX_SPLIT_SCENES = 2
const MIN_STREAK = 3
const MAX_SHARE_POSTERS = 9
const MUTED_BAR = '#b9b3d6'

const PERSONALITIES: Record<PersonalityType, { name: string; description: string }> = {
  ALL_OR_NOTHING: {
    name: 'All or Nothing',
    description: 'You love it or you are done with it. "It was fine" is not in your vocabulary.',
  },
  ENTHUSIAST: {
    name: 'The Enthusiast',
    description: 'Press play and you will find something to like. Every club needs one.',
  },
  TOUGH_CROWD: { name: 'Tough Crowd', description: 'Your applause has to be earned, and few films manage it.' },
  HEAD_OVER_HEART: {
    name: 'Two Minds',
    description: 'How good it was and how it made you feel are two separate verdicts.',
  },
  FAIR_JUDGE: { name: 'The Fair Judge', description: 'You use the whole scale, and you mean every step of it.' },
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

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
  const row = (item: StoryMovie, value?: string): SceneDetail => ({
    text: item.title,
    value,
    to: `/meetings/${item.meetingId}`,
  })
  const describe = (rating: WrappedRating) =>
    [rating.qualityOptionId, rating.sentimentOptionId].flatMap((id) => story.option(id)?.label ?? []).join(', ')
  const badges = (rating: WrappedRating) => [
    story.option(rating.qualityOptionId),
    story.option(rating.sentimentOptionId),
  ]
  const emojisOf = (rating: WrappedRating) => badges(rating).flatMap((option) => option?.emoji ?? [])
  const scenes: StoryScene[] = []

  scenes.push({
    id: 'opening',
    duration: 6500,
    entrance: 'fade',
    colors: [me.color, VIOLET],
    content: <OpeningScene story={story} />,
    share: {
      kicker: `${me.firstName}'s year in ${story.clubName}`,
      headline: String(year),
      summary: `${plural(totals.movieCount, 'film')} watched`,
      blocks: [],
      backdrop: { kind: 'collage', posterUrls: stats.posterUrls },
    },
  })

  const hours = Math.floor(totals.runtimeMinutes / 60)
  const days = (totals.runtimeMinutes / 1440).toFixed(1)
  const longest = movie(totals.longestMovieId)
  const shortest = movie(totals.shortestMovieId)
  scenes.push({
    id: 'time',
    duration: 10000,
    entrance: 'iris',
    colors: [VIOLET, me.color],
    content: <TimeScene story={story} />,
    details: {
      title: 'The numbers',
      items: [
        { text: 'Films', value: String(totals.movieCount) },
        ...(totals.previousMovieCount === undefined
          ? []
          : [{ text: `Films in ${year - 1}`, value: String(totals.previousMovieCount) }]),
        { text: 'Time', value: `${hours} h ${totals.runtimeMinutes % 60} min` },
        ...(longest ? [row(longest, `${longest.runtimeMinutes} min, the longest`)] : []),
        ...(shortest ? [row(shortest, `${shortest.runtimeMinutes} min, the shortest`)] : []),
        ...(totals.busiestMonth && totals.busiestMonthCount
          ? [
              {
                text: 'Busiest month',
                value: `${monthName(totals.busiestMonth)}, ${plural(totals.busiestMonthCount, 'film')}`,
              },
            ]
          : []),
      ],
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
      id: 'quality',
      kicker: 'Your go-to verdict',
      shareKicker: 'My go-to verdict',
      counts: stats.ratingHabits.quality,
      color: AMBER,
    },
    {
      id: 'sentiment',
      kicker: 'And how films usually left you',
      shareKicker: 'How films usually left me',
      counts: stats.ratingHabits.sentiment,
      color: ROSE,
    },
  ]
  scales.forEach(({ id, kicker, shareKicker, counts, color }, index) => {
    const favorite = mostUsed(counts)
    if (!favorite) return
    const total = counts.reduce((sum, item) => sum + item.count, 0)
    const label = story.option(favorite.optionId)?.label ?? ''
    scenes.push({
      id,
      duration: 7000,
      entrance: index === 0 ? 'rise' : 'wipe',
      colors: [color, me.color],
      content: <RatingsScene story={story} kicker={kicker} counts={counts} favorite={favorite} />,
      details: {
        title: 'Share of your films',
        items: counts.map(({ optionId, count }) => {
          const option = story.option(optionId)
          return { text: `${option?.emoji ?? ''} ${option?.label ?? ''}`.trim(), value: percent(count, total) }
        }),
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
      duration: 10000,
      entrance: 'wipe',
      colors: [me.color, BLUE],
      content: <MoodsScene story={story} moods={stats.moods} streak={streak} />,
      details: {
        title: 'Month by month',
        items: months.map((mood) => ({
          text: monthName(mood.month),
          value: `${plural(mood.movieCount, 'film')}, mood ${Math.round(mood.averageScore * 100)}%`,
        })),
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

  const { taste } = stats
  if (taste && taste.genres.length > 0) {
    const signature = taste.signatureGenre ?? taste.genres[0]
    scenes.push({
      id: 'taste',
      duration: 7500,
      entrance: 'zoom',
      colors: [ROSE, me.color],
      content: <TasteScene story={story} taste={taste} />,
      details: {
        title: 'Genres you picked',
        items: taste.genres.map((genre) => ({ text: genre.label, value: plural(genre.count, 'film') })),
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
      duration: 8000,
      entrance: 'iris',
      colors: [AMBER, VIOLET],
      content: <EraScene story={story} era={era} />,
      details: {
        title: 'Your picks by decade',
        items: [
          ...era.decades.map((decade) => ({ text: `${decade.label}s`, value: plural(decade.count, 'film') })),
          row(oldest, `${oldest.year}, oldest`),
          row(newest, `${newest.year}, newest`),
        ],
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
      duration: 8000,
      entrance: 'curtain',
      colors: [TEAL, BLUE],
      content: <PassportScene story={story} passport={stats.passport} />,
      details: {
        title: 'Every country',
        items: countries.map(({ label, count }) => ({
          text: countryName(label),
          value: `${plural(count, 'film')}${newCountries.includes(label) ? ', new' : ''}`,
        })),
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
      duration: 7000,
      entrance: 'curtain',
      colors: [VIOLET, TEAL],
      backdropUrl: movies[0].posterUrl,
      content: <DirectorScene story={story} director={director} />,
      details: { title: `${director.name}, best first`, items: movies.map((item) => row(item, item.year?.toString())) },
      share: {
        kicker: 'My director of the year',
        headline: director.name,
        summary: `${movies.length} films`,
        blocks: [
          { kind: 'fan', movies },
          { kind: 'text', lead: `${movies.length} films, and my favorite was`, text: movies[0].title },
        ],
      },
    })
  }

  if (stats.headVsHeart) {
    const own = stats.headVsHeart
    const target = story.movie(own.movieId)
    const quality = stats.ratingHabits.quality.findIndex((item) => item.optionId === own.rating.qualityOptionId)
    const sentiment = stats.ratingHabits.sentiment.findIndex((item) => item.optionId === own.rating.sentimentOptionId)
    const headline = quality < sentiment ? 'Brilliant. Never again.' : 'Guilty pleasure'
    scenes.push({
      id: 'head-heart',
      duration: 7500,
      entrance: 'wipe',
      colors: [BLUE, ROSE],
      backdropUrl: target.posterUrl,
      content: <HeadHeartScene story={story} own={own} headline={headline} />,
      details: { title: 'Head vs heart', items: [row(target, describe(own.rating))] },
      share: {
        kicker: target.title,
        headline,
        summary: `Head and heart said: ${describe(own.rating)}`,
        blocks: [
          { kind: 'split', movie: target },
          {
            kind: 'sides',
            sides: [
              { label: 'My head said', badges: [story.option(own.rating.qualityOptionId)] },
              { label: 'My heart said', badges: [story.option(own.rating.sentimentOptionId)] },
            ],
          },
        ],
      },
    })
  }

  const verdicts = [
    { label: 'You stood up for', shareLabel: 'I stood up for', own: stats.championed },
    { label: 'You were not impressed by', shareLabel: 'I was not impressed by', own: stats.dismissed },
  ].filter(
    (verdict): verdict is { label: string; shareLabel: string; own: WrappedOwnRating } => verdict.own !== undefined,
  )
  if (verdicts.length > 0) {
    scenes.push({
      id: 'critics',
      duration: 7500,
      entrance: 'rise',
      colors: [AMBER, ROSE],
      content: <CriticsScene story={story} verdicts={verdicts} />,
      details: {
        title: 'You vs IMDb',
        items: verdicts.map(({ own }) => {
          const item = story.movie(own.movieId)
          return row(item, `IMDb ${item.imdbRating?.toFixed(1)}, you: ${describe(own.rating)}`)
        }),
      },
      share: {
        kicker: 'IMDb had its say. I disagreed.',
        headline: 'Me vs the world',
        summary: verdicts.map(({ own }) => `${story.movie(own.movieId).title}: ${describe(own.rating)}`).join('. '),
        blocks: [
          {
            kind: verdicts.length > 1 ? 'verdicts' : 'films',
            films: verdicts.map(({ shareLabel, own }) => {
              const item = story.movie(own.movieId)
              return {
                eyebrow: shareLabel,
                movie: item,
                figure: `IMDb ${item.imdbRating?.toFixed(1)}`,
                badges: badges(own.rating),
              }
            }),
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
      duration: 8500,
      entrance: 'iris',
      colors: [me.color, them.color],
      content: <ReceptionScene story={story} companion={closest} />,
      details: {
        title: 'How picks landed',
        items: [
          ...stats.companions.map((companion) => ({
            text: story.person(companion.memberId).firstName,
            value: `liked ${companion.ownPicksLiked} of your ${companion.ownPicksRated}, ${Math.round(companion.closeness * 100)}% in tune`,
          })),
          ...(hit ? [row(hit, 'biggest hit')] : []),
          ...(flop ? [row(flop, 'biggest flop')] : []),
        ],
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

  stats.splits.slice(0, MAX_SPLIT_SCENES).forEach((split, index) => {
    const target = story.movie(split.movieId)
    const them = story.person(split.companionId)
    const shareTwist = twistFor(story, split, 'I')
    scenes.push({
      id: `divide-${index + 1}`,
      duration: 8500,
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
        items: stats.splits.map((item) =>
          row(
            story.movie(item.movieId),
            `You: ${describe(item.ownRating)}\n${story.person(item.companionId).firstName}: ${describe(item.companionRating)}`,
          ),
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
          ...(shareTwist ? [{ kind: 'text' as const, text: shareTwist, boxed: true }] : []),
        ],
        backdrop: { kind: 'crack' },
      },
    })
  })

  if (stats.perfectMatchIds.length > 0) {
    const movies = stats.perfectMatchIds.map(story.movie)
    const other = stats.companions.length === 1 ? story.person(stats.companions[0].memberId) : undefined
    const kicker = other ? `But you and ${other.firstName} will always have` : 'But the whole club agreed on'
    scenes.push({
      id: 'matches',
      duration: 7500,
      entrance: 'iris',
      colors: [other?.color ?? TEAL, me.color],
      content: <MatchesScene story={story} other={other} kicker={kicker} />,
      details: { title: 'Top marks from everyone', items: movies.map((item) => row(item, item.year?.toString())) },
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
      duration: 10000,
      entrance: 'fade',
      colors: [me.color, ROSE],
      content: <PersonalityScene story={story} personality={stats.personality} name={name} description={description} />,
      details: {
        title: 'How your reactions add up',
        items: [
          { text: 'Liked', value: plural(high, 'film') },
          { text: 'So-so', value: plural(middle, 'film') },
          { text: 'Disliked', value: plural(low, 'film') },
        ],
      },
      share: {
        kicker: 'All my ratings add up to a type. Mine is',
        headline: null,
        summary: `${name}. ${description}`,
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

  const bottom = stats.bottom.map(({ movieId, rating }, index) => ({
    position: stats.placedMovieCount - index,
    movie: story.movie(movieId),
    emojis: emojisOf(rating),
  }))
  if (bottom.length > 0) {
    scenes.push({
      id: 'bottom',
      duration: 9000,
      entrance: 'rise',
      colors: [BLUE, me.color],
      backdropUrl: bottom[0].movie.posterUrl,
      content: <RankingScene story={story} kicker={`Before the best, your bottom ${bottom.length}`} entries={bottom} />,
      details: {
        title: `Your bottom ${bottom.length}`,
        items: bottom.map(({ position, movie: item }) => row(item, `#${position}`)),
      },
      share: {
        kicker: `${year} at the movies`,
        headline: `My bottom ${bottom.length}`,
        summary: bottom.map(({ position, movie: item }) => `${position}: ${item.title}`).join(', '),
        blocks: [{ kind: 'ranking', entries: bottom, color: me.color }],
      },
    })
  }

  const top = stats.top.map(({ movieId, rating }, index) => ({
    position: index + 1,
    movie: story.movie(movieId),
    emojis: emojisOf(rating),
  }))
  if (top.length > 0) {
    scenes.push({
      id: 'top',
      duration: 10500,
      entrance: 'curtain',
      colors: [me.color, AMBER],
      backdropUrl: top[0].movie.posterUrl,
      content: <RankingScene story={story} kicker={`The best of your ${year}`} entries={top} />,
      details: {
        title: `Your top ${top.length}`,
        items: top.map(({ position, movie: item }) => row(item, `#${position}`)),
      },
      share: {
        kicker: `${year} at the movies`,
        headline: `My top ${top.length}`,
        summary: top.map(({ position, movie: item }) => `${position}: ${item.title}`).join(', '),
        blocks: [{ kind: 'ranking', entries: top, color: me.color }],
      },
    })
  }

  if (stats.posterUrls.length > 0) {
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
        backdrop: { kind: 'wall', posterUrls: stats.posterUrls },
      },
    })
  }

  return scenes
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

/** The best kind of split: somebody turned on their own pick. */
function twistFor(story: Story, split: WrappedSplit, voice: 'You' | 'I'): string | undefined {
  const { chosenById } = story.movie(split.movieId)
  const order = story.stats.ratingHabits.quality.map((item) => item.optionId)
  const own = order.indexOf(split.ownRating.qualityOptionId ?? '')
  const theirs = order.indexOf(split.companionRating.qualityOptionId ?? '')
  if (chosenById === story.me.id) {
    if (voice === 'I') return own > theirs ? 'And I was the one who picked it!' : 'My pick, by the way'
    return own > theirs ? 'And you were the one who picked it!' : 'Your pick, by the way'
  }
  if (chosenById !== split.companionId) return undefined
  const name = story.person(split.companionId).firstName
  return theirs > own ? `And ${name} was the one who picked it!` : `${name}'s pick, by the way`
}
