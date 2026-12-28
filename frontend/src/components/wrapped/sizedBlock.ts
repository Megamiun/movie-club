import type { ShareBlock } from './shareCard'
import type { SharePen } from './sharePen'

/** A block that is ready to draw, once the layout has settled how tall it may be. */
export interface SizedBlock {
  minHeight: number
  maxHeight: number
  draw: (top: number, height: number) => void
}

export type BlockOf<K extends ShareBlock['kind']> = Extract<ShareBlock, { kind: K }>

export const fixed = (height: number, draw: (top: number) => void): SizedBlock => ({
  minHeight: height,
  maxHeight: height,
  draw,
})

/** For a picture designed at one size: [draw] works from the middle of its top edge, and the whole picture shrinks when
 * the layout has less room for it. */
export const picture = (pen: SharePen, center: number, height: number, draw: () => void): SizedBlock => ({
  minHeight: height * 0.6,
  maxHeight: height,
  draw: (top, given) =>
    pen.scoped(() => {
      pen.ctx.translate(center, top)
      pen.ctx.scale(given / height, given / height)
      draw()
    }),
})
