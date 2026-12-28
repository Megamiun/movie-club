import type { GenreCount } from '../../api/types'
import { contrastTextColor, mixColors } from '../../utils/color'
import type { Story } from './story'

const NEUTRAL = '#b3b3b3'
/** The lean that already gets the member's full color. With two members, that is three picks to one. */
const FULL_LEAN = 0.5

export interface ColoredGenre {
  name: string
  count: number
  fill: string
  text: string
}

/** Grey when the club picks the genre evenly, closer to a member's color the more it is theirs. */
export function colorGenre(story: Story, genre: GenreCount): ColoredGenre {
  const member = story.person(genre.leaningMemberId)
  const fill = mixColors(NEUTRAL, member.color, Math.min(1, genre.lean / FULL_LEAN))
  return {
    name: genre.label === 'Science Fiction' ? 'Sci-Fi' : genre.label,
    count: genre.count,
    fill,
    text: contrastTextColor(fill),
  }
}
