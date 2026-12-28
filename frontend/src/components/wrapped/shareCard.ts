import type { RatingOption } from '../../api/types'
import type { ColoredGenre } from './genreColor'
import type { Moods } from './moodLine'
import type { MoodStreak } from './scenes/MoodsScene'
import type { RankingEntry } from './scenes/RankingScene'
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
  /** `minLines` keeps space for a longer text, and a hidden one draws nothing but keeps its space: pictures next to a text
   * then stay the same size. */
  | { kind: 'text'; lead?: string; text: string; minLines?: number; hidden?: boolean }
  | { kind: 'ranking'; entries: RankingEntry[]; color: string }
  /** A ranking without films. */
  | { kind: 'unranked'; color: string }
  | { kind: 'mood'; moods: Moods; color: string }
  | { kind: 'streak'; streak: MoodStreak }
  | { kind: 'bubbles'; signature: ColoredGenre; others: ColoredGenre[] }
  | { kind: 'timeline'; movies: StoryMovie[] }
  | { kind: 'stamps'; stamps: Stamp[]; color: string }
  | { kind: 'spread'; movies: StoryMovie[] }
  | { kind: 'split'; movie: StoryMovie }
  | {
      kind: 'typeCard'
      person: StoryPerson
      name: string
      description: string
      stats: { figure: string; label: string }[]
    }

export type ShareBackdrop =
  /** Fills the whole image with these posters, with nothing but the headline in the middle. */
  | { kind: 'collage'; posterUrls: string[] }
  /** Shows every one of these posters uncovered, in order, with nothing but the headline above them. */
  | { kind: 'wall'; posterUrls: string[] }
  | { kind: 'crack'; hasClosingLine: boolean }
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
      case 'spread':
      case 'timeline':
        return block.movies
      case 'films':
      case 'verdicts':
        return block.films.map((film) => film.movie)
      case 'ranking':
        return block.entries.map((entry) => entry.movie)
      case 'streak':
        return block.streak.movies
      case 'split':
        return [block.movie]
      default:
        return []
    }
  })
  return [...new Set(movies.flatMap((movie) => movie.posterUrl ?? []))]
}

export function peopleOf(card: ShareCard): StoryPerson[] {
  return card.blocks.flatMap((block) => {
    if (block.kind === 'typeCard') return [block.person]
    if (block.kind === 'sides') return block.sides.flatMap((side) => side.person ?? [])
    return []
  })
}
