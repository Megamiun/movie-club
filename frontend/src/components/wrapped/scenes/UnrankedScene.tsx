import { Box } from '@mui/material'
import { MotionBox } from '../MotionBox'
import { Reveal } from '../Reveal'
import { SceneFrame } from '../SceneFrame'
import type { Story } from '../story'
import { DISPLAY_FONT, u } from '../units'

const SMALL_POSTERS = 4

/** Stands in for the best and the worst when the member ranked nothing: the same picture, without the films. */
export function UnrankedScene({
  story,
  kicker,
  scolding,
}: {
  story: Story
  kicker: string
  scolding: { lead: string; text: string }
}) {
  return (
    <SceneFrame kicker={kicker}>
      <MotionBox
        initial={{ scale: 0, opacity: 0, rotate: -20 }}
        animate={{ scale: 1, opacity: 1, rotate: 0 }}
        transition={{ delay: 0.8, type: 'spring', stiffness: 110, damping: 11 }}
      >
        <Blank width={58} color={story.me.color} />
      </MotionBox>
      <Box sx={{ display: 'flex', gap: u(4.6) }}>
        {Array.from({ length: SMALL_POSTERS }, (_, index) => (
          <Reveal key={index} delay={1.2 + index * 0.15}>
            <Blank width={18} color="rgba(255, 255, 255, 0.5)" />
          </Reveal>
        ))}
      </Box>
      <Reveal delay={2.2} sx={{ fontSize: u(4.4), lineHeight: 1.35 }}>
        {scolding.lead}
        <Box sx={{ fontSize: u(6), fontWeight: 800 }}>{scolding.text}</Box>
      </Reveal>
    </SceneFrame>
  )
}

function Blank({ width, color }: { width: number; color: string }) {
  return (
    <Box
      sx={{
        width: u(width),
        aspectRatio: '2 / 3',
        borderRadius: u(2),
        border: `${u(0.6)} dashed ${color}`,
        bgcolor: 'rgba(255, 255, 255, 0.05)',
        display: 'grid',
        placeItems: 'center',
        fontFamily: DISPLAY_FONT,
        fontSize: u(width * 0.6),
        lineHeight: 1,
        color,
      }}
    >
      ?
    </Box>
  )
}
