import type { ReactNode } from 'react'
import type {
  ClubDetail,
  ClubMember,
  RatingOption,
  RatingScale,
  WrappedMovie,
  WrappedRating,
  WrappedStats,
} from '../../api/types'
import { resolveTitle } from '../../utils/title'
import { cachedTranslations } from '../../utils/translationsCache'
import type { ShareCard } from './shareCard'

export interface StoryPerson {
  id: string
  name: string
  firstName: string
  color: string
  photoUrl: string | null
}

export interface StoryMovie extends WrappedMovie {
  title: string
}

export interface Story {
  year: number
  clubId: string
  clubName: string
  stats: WrappedStats
  me: StoryPerson
  person: (id: string) => StoryPerson
  movie: (id: string) => StoryMovie
  /** The member's own rating. */
  rating: (movieId: string) => WrappedRating
  /** Of every movie the member watched, in that order. */
  posterUrls: string[]
  option: (id: string | undefined) => RatingOption | undefined
}

/** `iris` and `curtain` are the film-projector ones; every kind falls back to a fade under reduced motion. */
export type SceneEntrance = 'fade' | 'iris' | 'curtain' | 'rise' | 'wipe' | 'zoom'

export interface StoryScene {
  id: string
  /** Milliseconds before moving on. Null waits for the viewer. */
  duration: number | null
  entrance: SceneEntrance
  /** Leaves the club's name out of the top bar, for a scene that uses that space itself. */
  ownsTopBar?: boolean
  colors: [string, string]
  backdropUrl?: string
  content: ReactNode
  /** The desktop side panel: what the scene leaves out. */
  details?: { title: string; content: ReactNode }
  /** Without one, the scene can't be shared. */
  share?: ShareCard
}

const FALLBACK_COLOR = '#c9c4e8'

export function toPerson(member: ClubMember | undefined, id: string): StoryPerson {
  const name = member?.name ?? 'Former member'
  return {
    id,
    name,
    firstName: name.split(' ')[0],
    color: member?.color ?? FALLBACK_COLOR,
    photoUrl: member?.photoUrl ?? null,
  }
}

/** Reads translations from the cache, so load the ones the titles need first. */
export function createStory(
  club: ClubDetail,
  scales: RatingScale[],
  stats: WrappedStats,
  year: number,
  memberId: string,
): Story {
  const people = new Map(club.members.map((member) => [member.memberId, toPerson(member, member.memberId)]))
  const movies = new Map(
    stats.movies.map((movie) => {
      const translations = cachedTranslations('movie', movie.id) ?? []
      return [movie.id, { ...movie, title: resolveTitle({ ...movie, translations }, club) }]
    }),
  )
  const ratings = new Map(stats.watched.map((item) => [item.movieId, item.rating]))
  const options = new Map(scales.flatMap((scale) => scale.options.map((option) => [option.id, option] as const)))
  const person = (id: string) => people.get(id) ?? toPerson(undefined, id)

  return {
    year,
    clubId: club.id,
    clubName: club.name,
    stats,
    me: person(memberId),
    person,
    movie: (id) => movies.get(id)!,
    rating: (movieId) => ratings.get(movieId) ?? {},
    posterUrls: stats.watched.flatMap((item) => movies.get(item.movieId)?.posterUrl ?? []),
    option: (id) => (id ? options.get(id) : undefined),
  }
}
