import type { OptionCount, PersonalityType, WrappedOwnRating, WrappedRating, WrappedSplit } from '../../api/types'
import { countryName } from '../../utils/country'
import { CriticsScene } from './scenes/CriticsScene'
import { DirectorScene } from './scenes/DirectorScene'
import { DivideScene } from './scenes/DivideScene'
import { EraScene } from './scenes/EraScene'
import { FinaleScene } from './scenes/FinaleScene'
import { HabitsScene } from './scenes/HabitsScene'
import { HeadHeartScene } from './scenes/HeadHeartScene'
import { MatchesScene } from './scenes/MatchesScene'
import { MoodsScene } from './scenes/MoodsScene'
import { OpeningScene } from './scenes/OpeningScene'
import { PassportScene } from './scenes/PassportScene'
import { PersonalityScene } from './scenes/PersonalityScene'
import { QuoteScene } from './scenes/QuoteScene'
import { ReceptionScene } from './scenes/ReceptionScene'
import { TasteScene } from './scenes/TasteScene'
import { TimeScene } from './scenes/TimeScene'
import type { SceneDetail, Story, StoryMovie, StoryScene } from './story'
import { monthName } from './units'

const VIOLET = '#7c5cff'
const ROSE = '#ff5c8a'
const AMBER = '#ffb84d'
const TEAL = '#3dd6c6'
const BLUE = '#5c8dff'

const MAX_SPLIT_SCENES = 2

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

const posters = (...movies: (StoryMovie | undefined)[]) => movies.flatMap((movie) => movie?.posterUrl ?? [])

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
      lines: [`${plural(totals.movieCount, 'film')} watched`],
      posterUrls: stats.posterUrls.slice(0, 6),
      people: [me],
    },
  })

  const hours = Math.floor(totals.runtimeMinutes / 60)
  const longest = movie(totals.longestMovieId)
  scenes.push({
    id: 'time',
    duration: 7500,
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
      lines: [`${hours} hours`, `${(totals.runtimeMinutes / 1440).toFixed(1)} days without a break`],
      posterUrls: stats.posterUrls.slice(0, 6),
    },
  })

  const favorite = mostUsed(stats.ratingHabits.quality)
  if (favorite) {
    const reaction = mostUsed(stats.ratingHabits.sentiment)
    const countRow = ({ optionId, count }: OptionCount): SceneDetail => {
      const option = story.option(optionId)
      return { text: `${option?.emoji ?? ''} ${option?.label ?? ''}`.trim(), value: String(count) }
    }
    scenes.push({
      id: 'habits',
      duration: 7500,
      entrance: 'rise',
      colors: [AMBER, me.color],
      content: <HabitsScene story={story} favorite={favorite} reaction={reaction} />,
      details: { title: 'Your reactions', items: stats.ratingHabits.sentiment.map(countRow) },
      share: {
        kicker: 'My go-to verdict',
        headline: story.option(favorite.optionId)?.label ?? '',
        lines: stats.ratingHabits.quality.map(countRow).map(({ text, value }) => `${text}: ${value}`),
      },
    })
  }

  if (stats.moods) {
    const { months, likedStreak, streakStartId, streakEndId } = stats.moods
    const best = months.reduce((a, b) => (b.averageScore > a.averageScore ? b : a))
    scenes.push({
      id: 'moods',
      duration: 8500,
      entrance: 'wipe',
      colors: [me.color, BLUE],
      content: <MoodsScene story={story} moods={stats.moods} />,
      details: {
        title: 'Month by month',
        items: months.map((mood) => ({
          text: monthName(mood.month),
          value: `${plural(mood.movieCount, 'film')}, mood ${Math.round(mood.averageScore * 100)}%`,
        })),
      },
      share: {
        kicker: 'My happiest month at the movies',
        headline: monthName(best.month),
        lines: likedStreak >= 3 ? [`Longest winning streak: ${likedStreak} films I liked in a row`] : [],
        posterUrls: posters(movie(streakStartId), movie(streakEndId)),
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
        kicker: 'My signature genre',
        headline: signature.label,
        lines: [`${signature.count} of the ${taste.pickCount} films I picked`],
        people: [me],
      },
    })
  }

  if (stats.era) {
    const { era } = stats
    const oldest = story.movie(era.oldestMovieId)
    const newest = story.movie(era.newestMovieId)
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
        kicker: 'My average pick is from',
        headline: String(era.averageYear),
        lines: [`From ${oldest.year} to ${newest.year}`],
        posterUrls: oldest.id === newest.id ? posters(oldest) : posters(oldest, newest),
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
        headline: `${countries.length} countries`,
        lines: newCountries.length > 0 ? [`For the first time: ${newCountries.map(countryName).join(', ')}`] : [],
        posterUrls: stats.posterUrls.slice(0, 6),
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
        lines: [`${movies.length} films`],
        posterUrls: posters(...movies.slice(0, 6)),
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
        lines: [
          `My head said: ${story.option(own.rating.qualityOptionId)?.label}`,
          `My heart said: ${story.option(own.rating.sentimentOptionId)?.label}`,
        ],
        posterUrls: posters(target),
      },
    })
  }

  const verdicts = [
    { label: 'You stood up for', own: stats.championed },
    { label: 'You were not impressed by', own: stats.dismissed },
  ].filter((verdict): verdict is { label: string; own: WrappedOwnRating } => verdict.own !== undefined)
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
        lines: verdicts.map(({ own }) => {
          const item = story.movie(own.movieId)
          return `${item.title}: IMDb ${item.imdbRating?.toFixed(1)}, me ${story.option(own.rating.qualityOptionId)?.label}`
        }),
        posterUrls: posters(...verdicts.map(({ own }) => story.movie(own.movieId))),
      },
    })
  }

  if (stats.quote) {
    const target = story.movie(stats.quote.movieId)
    scenes.push({
      id: 'quote',
      duration: 8000 + Math.min(stats.quote.text.length * 25, 7000),
      entrance: 'fade',
      colors: [me.color, VIOLET],
      backdropUrl: target.posterUrl,
      content: <QuoteScene story={story} quote={stats.quote} />,
      details: { title: 'In your own words', items: [row(target, target.year?.toString())] },
      share: {
        kicker: target.title,
        headline: 'In my own words',
        lines: [`“${stats.quote.text}”`],
        posterUrls: posters(target),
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
        kicker: 'Did my picks land?',
        headline: `${Math.round((closest.ownPicksLiked / closest.ownPicksRated) * 100)}% yes`,
        lines: [`${them.firstName} liked ${closest.ownPicksLiked} of my ${closest.ownPicksRated} picks`],
        posterUrls: posters(hit, flop),
        people: [me, them],
      },
    })
  }

  stats.splits.slice(0, MAX_SPLIT_SCENES).forEach((split, index) => {
    const target = story.movie(split.movieId)
    const them = story.person(split.companionId)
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
          twist={twistFor(story, split)}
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
        lines: [
          `${me.firstName}: ${describe(split.ownRating)}`,
          `${them.firstName}: ${describe(split.companionRating)}`,
        ],
        posterUrls: posters(target),
        people: [me, them],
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
        lines: ['Top marks for quality and for feeling'],
        posterUrls: posters(...movies.slice(0, 6)),
      },
    })
  }

  if (stats.personality) {
    const { name, description } = PERSONALITIES[stats.personality.type]
    const { high, middle, low } = stats.personality
    scenes.push({
      id: 'personality',
      duration: 8500,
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
      share: { kicker: 'My movie club type', headline: name, lines: [description], people: [me] },
    })
  }

  if (stats.topMovieIds.length > 0) {
    const top = stats.topMovieIds.map(story.movie)
    scenes.push({
      id: 'finale',
      duration: null,
      entrance: 'curtain',
      colors: [me.color, AMBER],
      backdropUrl: top[0].posterUrl,
      content: <FinaleScene story={story} />,
      details: { title: `Your top ${top.length}`, items: top.map((item, index) => row(item, `#${index + 1}`)) },
      share: {
        kicker: `${year} at the movies`,
        headline: `My top ${top.length}`,
        lines: top.map((item, index) => `${index + 1}. ${item.title}`),
        posterUrls: posters(...top),
      },
    })
  }

  return scenes
}

/** The best kind of split: somebody turned on their own pick. */
function twistFor(story: Story, split: WrappedSplit): string | undefined {
  const { chosenById } = story.movie(split.movieId)
  const order = story.stats.ratingHabits.quality.map((item) => item.optionId)
  const own = order.indexOf(split.ownRating.qualityOptionId ?? '')
  const theirs = order.indexOf(split.companionRating.qualityOptionId ?? '')
  if (chosenById === story.me.id) return own > theirs ? 'And you were the one who picked it!' : 'Your pick, by the way'
  if (chosenById !== split.companionId) return undefined
  const name = story.person(split.companionId).firstName
  return theirs > own ? `And ${name} was the one who picked it!` : `${name}'s pick, by the way`
}
