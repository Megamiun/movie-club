import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import { FitBox } from './FitBox'
import { fitHeadline } from './fitHeadline'
import { Reveal } from './Reveal'
import { DISPLAY_FONT, u } from './units'

/** Kickers this long only just fit on one line, or only just don't, depending on a name or the phone's font. A narrower
 * box puts them on two lines every time. */
const isBorderline = (kicker: ReactNode) => typeof kicker === 'string' && kicker.length >= 28 && kicker.length <= 50

const KICKER_LINE = 7.2

/** The common scene layout: a small line, a big line, then the scene's own picture. The small line always gets the height
 * of two, so the rest starts at the same place on every scene. */
export function SceneFrame({
  kicker,
  headline,
  headlineSize = 14,
  isVariable = false,
  pictureOnTop = false,
  children,
}: {
  kicker: ReactNode
  headline?: ReactNode
  headlineSize?: number
  /** For a headline that comes from the data, such as a name or a title. */
  isVariable?: boolean
  /** Lets the picture cover the kicker where they meet. */
  pictureOnTop?: boolean
  children?: ReactNode
}) {
  const fitted = isVariable && typeof headline === 'string' ? fitHeadline(headline, headlineSize) : undefined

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
      <Reveal
        delay={0.15}
        sx={{
          position: 'relative',
          zIndex: pictureOnTop ? 0 : 1,
          minHeight: u(KICKER_LINE * 2),
          display: 'flex',
          alignItems: 'flex-end',
          fontSize: u(4.8),
          lineHeight: 1.5,
          fontWeight: 600,
          opacity: 0.85,
          maxWidth: isBorderline(kicker) ? u(62) : undefined,
          textWrap: 'balance',
        }}
      >
        <span>{kicker}</span>
      </Reveal>
      {headline !== undefined && (
        <Reveal
          delay={0.35}
          sx={{
            position: 'relative',
            zIndex: 1,
            mt: u(2.5),
            fontFamily: DISPLAY_FONT,
            fontSize: u(fitted?.size ?? headlineSize),
            lineHeight: 1.08,
            textTransform: 'uppercase',
            textWrap: 'balance',
            maxWidth: '100%',
            overflowWrap: 'anywhere',
            ...(fitted
              ? {
                  display: 'grid',
                  placeItems: 'center',
                  height: u(fitted.height),
                  whiteSpace: fitted.isOneLine ? 'nowrap' : undefined,
                }
              : { whiteSpace: 'pre-line' }),
          }}
        >
          {fitted ? <span>{headline}</span> : headline}
        </Reveal>
      )}
      <Box sx={{ height: u(4), flexShrink: 0 }} />
      <FitBox gap={u(5)}>{children}</FitBox>
    </Box>
  )
}
