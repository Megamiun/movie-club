import { Tooltip } from '@mui/material'
import type { ReactElement } from 'react'

const BACKGROUND = '#3b3550'

/** A tooltip for what a chart draws but doesn't write out. */
export function Hint({ title, children }: { title: string; children: ReactElement }) {
  return (
    <Tooltip
      title={title}
      arrow
      disableInteractive
      placement="top"
      slotProps={{
        // In full screen only what is inside the player is drawn, so the tooltip can't go in the body.
        popper: { container: () => document.fullscreenElement ?? document.body },
        tooltip: { sx: { bgcolor: BACKGROUND, fontSize: 13, whiteSpace: 'pre-line', textAlign: 'center' } },
        arrow: { sx: { color: BACKGROUND } },
      }}
    >
      {children}
    </Tooltip>
  )
}
