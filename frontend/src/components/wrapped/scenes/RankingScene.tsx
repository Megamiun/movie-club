import { Box } from '@mui/material'
import { EMOJI_BADGE } from '../../../utils/canvas'
import { BURST_OPACITY, emojiBurst } from '../emojiBurst'
import { MotionBox } from '../MotionBox'
import { Poster } from '../Poster'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import { DARK, NUMERAL_OVERLAP, RATING_BADGE } from '../sharePen'
import type { Story, StoryMovie } from '../story'
import { DISPLAY_FONT, u } from '../units'

const STEP = 0.7
const POSTER_WIDTH = 63
const SMALL_WIDTH = 18
const BURST_COUNT = 48
/** Where emojis appear: 0 is the poster's centre, 1 its edge. */
const BURST_START = 0.8
/** How far emojis fly upwards compared with the other directions, so that they only brush the header. */
const UPWARD = 0.62

export interface RankingEntry {
  position: number
  movie: StoryMovie
  /** The member's own rating. The first entry's burst out of its poster. */
  emojis: string[]
}

/** Counts up to the first entry, which gets the spotlight. */
export function RankingScene({
  story,
  kicker,
  entries,
  scolding,
}: {
  story: Story
  kicker: string
  entries: RankingEntry[]
  /** For a member who ranked too few films. A hidden one only keeps its space, so that the best and the worst are the same
   * size. */
  scolding?: { lead: string; text: string; hidden?: boolean }
}) {
  const [{ movie: star, position, emojis }, ...others] = entries
  const starDelay = 0.8 + others.length * STEP

  return (
    <SceneFrame kicker={kicker} pictureOnTop>
      <MotionBox
        initial={{ scale: 0, opacity: 0, rotate: -20 }}
        animate={{ scale: 1, opacity: 1, rotate: 0 }}
        transition={{ delay: starDelay, type: 'spring', stiffness: 110, damping: 11 }}
        // A wide number needs more room on the left.
        sx={{ position: 'relative', left: u(position > 9 ? 3 : 0) }}
      >
        <Poster movie={star} width={POSTER_WIDTH} sx={{ boxShadow: `0 0 ${u(16)} ${story.me.color}` }} />
        <Burst emojis={emojis} delay={starDelay + 0.3} />
        <Numeral
          value={position}
          size={position > 99 ? 20 : position > 9 ? 28 : 34}
          color={story.me.color}
          left={0}
          bottom={-1}
          outside={1 - NUMERAL_OVERLAP}
        />
      </MotionBox>
      <Box sx={{ position: 'relative', zIndex: 1, display: 'flex', gap: u(4.6), mb: u(3) }}>
        {others.map((entry, index) => (
          <MotionBox
            key={entry.movie.id}
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{
              delay: 0.8 + (others.length - 1 - index) * STEP,
              type: 'spring',
              stiffness: 140,
              damping: 15,
            }}
            sx={{ position: 'relative' }}
          >
            <Poster movie={entry.movie} width={SMALL_WIDTH} />
            <RatingBadges emojis={entry.emojis} />
            <Numeral value={entry.position} size={entry.position > 9 ? 6.5 : 8} color="#fff" left={1} bottom={-0.8} />
          </MotionBox>
        ))}
      </Box>
      {scolding && (
        <Reveal
          delay={starDelay + 1.2}
          sx={{
            position: 'relative',
            zIndex: 1,
            fontSize: u(4.4),
            lineHeight: 1.35,
            visibility: scolding.hidden ? 'hidden' : undefined,
          }}
        >
          {scolding.lead}
          <Box sx={{ fontSize: u(6), fontWeight: 800 }}>{scolding.text}</Box>
        </Reveal>
      )}
    </SceneFrame>
  )
}

/** The same badges as on the monthly share image. */
function RatingBadges({ emojis }: { emojis: string[] }) {
  const radius = SMALL_WIDTH * RATING_BADGE
  return emojis.map((emoji, index) => (
    <Box
      key={index}
      aria-hidden
      sx={{
        position: 'absolute',
        left: '100%',
        top: u(radius * EMOJI_BADGE.spacing * (index + 0.5)),
        transform: 'translate(-50%, -50%)',
        width: u(radius * 2),
        height: u(radius * 2),
        borderRadius: '50%',
        bgcolor: EMOJI_BADGE.color,
        display: 'grid',
        placeItems: 'center',
        fontSize: u(radius * EMOJI_BADGE.emojiSize),
        lineHeight: 1,
      }}
    >
      {emoji}
    </Box>
  ))
}

/** A large numeral with a dark edge, readable on top of any poster. The share image draws the same
 * one. */
function Numeral({
  value,
  size,
  color,
  left,
  bottom,
  outside = 0.5,
}: {
  value: number
  size: number
  color: string
  left: number
  bottom: number
  /** 0 to 1: how much of the numeral goes to the left of [left]. */
  outside?: number
}) {
  return (
    <Box
      data-value={value}
      sx={{
        position: 'absolute',
        left: u(left),
        bottom: u(bottom),
        transform: `translateX(${-outside * 100}%)`,
        isolation: 'isolate',
        fontFamily: DISPLAY_FONT,
        fontSize: u(size),
        lineHeight: 1,
        color,
        // The edge is a second copy underneath, because a stroke on the numeral itself would eat into it.
        '&::before': {
          content: 'attr(data-value)',
          position: 'absolute',
          inset: 0,
          zIndex: -1,
          color: DARK,
          WebkitTextStroke: `${u(size * 0.16)} ${DARK}`,
        },
      }}
    >
      {value}
    </Box>
  )
}

function Burst({ emojis, delay }: { emojis: string[]; delay: number }) {
  return (
    <Box aria-hidden sx={{ position: 'absolute', top: '50%', left: '50%', pointerEvents: 'none' }}>
      {emojiBurst(emojis, BURST_COUNT, POSTER_WIDTH).map((piece, index) => {
        const size = 4 + piece.scale * 4
        const distance = 12 + piece.reach * 44
        const start = delay + (index < BURST_COUNT / 2 ? 0 : ((index % 12) / 12) * 1.6)
        // Percentages of the piece's own size, because Motion can't animate the `min()` in `u`.
        const percent = (units: number) => `${(units / size) * 100}%`
        const endX = piece.edgeX + piece.directionX * distance
        const endY = piece.edgeY + piece.directionY * distance * (piece.directionY < 0 ? UPWARD : 1)
        return (
          <MotionBox
            key={index}
            initial={{
              x: percent(piece.edgeX * BURST_START),
              y: percent(piece.edgeY * BURST_START),
              scale: 0,
              opacity: 0,
            }}
            animate={{
              x: percent(endX),
              y: percent(endY),
              rotate: piece.tilt * 2,
              scale: [0, 1, 1],
              opacity: [0, BURST_OPACITY, BURST_OPACITY, 0],
            }}
            transition={{
              delay: start,
              duration: 3.4,
              // Shoots out, slows down, and is still moving when it fades.
              ease: [0.12, 0.55, 0.6, 0.85],
              scale: { delay: start, duration: 3.4, times: [0, 0.12, 1] },
              opacity: { delay: start, duration: 3.4, times: [0, 0.08, 0.6, 1], ease: 'linear' },
            }}
            sx={{
              position: 'absolute',
              width: u(size),
              height: u(size),
              m: u(-size / 2),
              display: 'grid',
              placeItems: 'center',
              fontSize: u(size * 0.85),
              lineHeight: 1,
            }}
          >
            {piece.emoji}
          </MotionBox>
        )
      })}
    </Box>
  )
}
