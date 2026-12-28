import type { LabelCount, RatingOption } from '../../api/types'
import type { Moods } from './moodLine'
import type { MoodStreak } from './scenes/MoodsScene'
import type { Stamp } from './stamps'
import type { StoryMovie, StoryPerson } from './story'

export interface ShareBar {
  emoji?: string
  label: string
  count: number
  color: string
  /** Stands out from the other rows. */
  focus: boolean
}

export interface ShareFilm {
  eyebrow: string
  movie: StoryMovie
  figure?: string
  badges?: (RatingOption | undefined)[]
}

export interface ShareSide {
  person?: StoryPerson
  /** 0 to 1: draws a ring around the photo, filled this far. */
  share?: number
  figure?: string
  label: string
  badges?: (RatingOption | undefined)[]
}

/** One piece of a share image. `renderShareCard` stacks them under the headline. The ones named after a picture draw the
 * same picture as their slide. */
export type ShareBlock =
  | { kind: 'posters'; movies: StoryMovie[] }
  | { kind: 'films'; films: ShareFilm[] }
  | { kind: 'verdicts'; films: ShareFilm[] }
  | { kind: 'sides'; sides: ShareSide[] }
  | { kind: 'stats'; stats: { figure: string; label: string; color?: string }[] }
  | { kind: 'bars'; bars: ShareBar[] }
  | { kind: 'text'; lead?: string; text: string; boxed?: boolean }
  | { kind: 'ranking'; entries: { position: number; movie: StoryMovie }[]; color: string }
  | { kind: 'mood'; moods: Moods; color: string }
  | { kind: 'streak'; streak: MoodStreak }
  | { kind: 'bubbles'; genres: LabelCount[]; signature: LabelCount; color: string }
  | { kind: 'timeline'; movies: StoryMovie[] }
  | { kind: 'stamps'; stamps: Stamp[]; color: string }
  | { kind: 'fan'; movies: StoryMovie[] }
  | { kind: 'split'; movie: StoryMovie }
  | {
      kind: 'typeCard'
      person: StoryPerson
      name: string
      description: string
      stats: { figure: string; label: string }[]
    }

export type ShareBackdrop =
  /** Fills the whole image with these posters, with the headline across the middle. */
  | { kind: 'collage'; posterUrls: string[]; person: StoryPerson }
  | { kind: 'crack' }
  | { kind: 'circles'; colors: [string, string] }

export interface ShareCard {
  kicker: string
  /** Null when a block already shows it. */
  headline: string | null
  /** What the picture shows, for screen readers. */
  summary: string
  blocks: ShareBlock[]
  backdrop?: ShareBackdrop
}

export function posterUrlsOf(card: ShareCard): string[] {
  const movies = card.blocks.flatMap((block): StoryMovie[] => {
    switch (block.kind) {
      case 'posters':
      case 'fan':
      case 'timeline':
        return block.movies
      case 'films':
      case 'verdicts':
        return block.films.map((film) => film.movie)
      case 'ranking':
        return block.entries.map((entry) => entry.movie)
      case 'streak':
        return [block.streak.start, block.streak.end]
      case 'split':
        return [block.movie]
      default:
        return []
    }
  })
  return [...new Set(movies.flatMap((movie) => movie.posterUrl ?? []))]
}

export function peopleOf(card: ShareCard): StoryPerson[] {
  const people = card.blocks.flatMap((block) => {
    if (block.kind === 'typeCard') return [block.person]
    if (block.kind === 'sides') return block.sides.flatMap((side) => side.person ?? [])
    return []
  })
  return card.backdrop?.kind === 'collage' ? [card.backdrop.person, ...people] : people
}
