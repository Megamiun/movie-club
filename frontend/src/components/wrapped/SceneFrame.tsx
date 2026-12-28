import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import { FitBox } from './FitBox'
import { Reveal } from './Reveal'
import { DISPLAY_FONT, u } from './units'

/** The common scene layout: a small line, a big line, then the scene's own picture. */
export function SceneFrame({
  kicker,
  headline,
  headlineSize = 14,
  children,
}: {
  kicker: ReactNode
  headline?: ReactNode
  headlineSize?: number
  children?: ReactNode
}) {
  return (
    <Box
      sx={{
        position: 'absolute',
        inset: 0,
        pt: `calc(env(safe-area-inset-top) + max(${u(20)}, 64px))`,
        pb: `calc(env(safe-area-inset-bottom) + ${u(9)})`,
        px: u(7),
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
      }}
    >
      <Reveal delay={0.15} sx={{ fontSize: u(4.8), fontWeight: 600, opacity: 0.85, textWrap: 'balance' }}>
        {kicker}
      </Reveal>
      {headline !== undefined && (
        <Reveal
          delay={0.35}
          sx={{
            mt: u(2.5),
            fontFamily: DISPLAY_FONT,
            fontSize: u(headlineSize),
            lineHeight: 1.08,
            textTransform: 'uppercase',
            textWrap: 'balance',
            maxWidth: '100%',
            overflowWrap: 'anywhere',
          }}
        >
          {headline}
        </Reveal>
      )}
      <Box sx={{ height: u(4), flexShrink: 0 }} />
      <FitBox gap={u(5)}>{children}</FitBox>
    </Box>
  )
}
