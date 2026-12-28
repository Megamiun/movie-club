import { Box } from '@mui/material'
import type { OptionCount } from '../../../api/types'
import { CountUp } from '../CountUp'
import { MotionBox } from '../MotionBox'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { u } from '../units'

export function HabitsScene({
  story,
  favorite,
  reaction,
}: {
  story: Story
  favorite: OptionCount
  reaction?: OptionCount
}) {
  const max = favorite.count
  const favoriteOption = story.option(favorite.optionId)
  const reactionOption = story.option(reaction?.optionId)

  return (
    <SceneFrame kicker="Your go-to verdict" headline={favoriteOption?.label}>
      <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: u(3) }}>
        {story.stats.ratingHabits.quality.map(({ optionId, count }, index) => {
          const option = story.option(optionId)
          return (
            <Reveal
              key={optionId}
              delay={0.7 + index * 0.12}
              sx={{ display: 'flex', alignItems: 'center', gap: u(2.5), fontSize: u(4.2), fontWeight: 600 }}
            >
              <Box sx={{ width: u(33), textAlign: 'right', flexShrink: 0, whiteSpace: 'nowrap' }}>
                {option?.label} {option?.emoji}
              </Box>
              <Box sx={{ flex: 1, height: u(8) }}>
                <MotionBox
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ delay: 1 + index * 0.12, type: 'spring', stiffness: 80, damping: 15 }}
                  sx={{
                    height: '100%',
                    width: `${(count / max) * 100}%`,
                    minWidth: count > 0 ? u(1) : 0,
                    transformOrigin: 'left',
                    borderRadius: u(1.5),
                    bgcolor: option?.color,
                  }}
                />
              </Box>
              <Box sx={{ width: u(8), textAlign: 'left' }}>
                <CountUp to={count} delay={1 + index * 0.12} />
              </Box>
            </Reveal>
          )
        })}
      </Box>
      {reaction && reactionOption && (
        <Reveal delay={2.8} sx={{ fontSize: u(4.8), fontWeight: 600, textWrap: 'balance' }}>
          And your usual reaction: {reactionOption.emoji} {reactionOption.label}, {reaction.count} times
        </Reveal>
      )}
    </SceneFrame>
  )
}
