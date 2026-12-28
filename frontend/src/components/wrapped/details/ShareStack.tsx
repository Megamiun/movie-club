import { Box } from '@mui/material'
import { MotionBox } from '../MotionBox'
import { Hint } from './Hint'

export interface StackPart {
  icon?: string
  label: string
  count: number
  color: string
}

/** One bar split by how much each part takes, then the share of each. */
export function ShareStack({ parts }: { parts: StackPart[] }) {
  const total = parts.reduce((sum, part) => sum + part.count, 0)
  return (
    <>
      <StackBar parts={parts} height={28} />
      <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 1.25 }}>
        {parts.map((part) => (
          <Box
            component="li"
            key={part.label}
            sx={{ display: 'flex', alignItems: 'center', gap: 1.5, opacity: part.count > 0 ? 1 : 0.45 }}
          >
            <Box aria-hidden sx={{ width: 12, height: 12, borderRadius: '4px', bgcolor: part.color, flexShrink: 0 }} />
            <Box sx={{ flex: 1 }}>
              {part.icon} {part.label}
            </Box>
            <Box sx={{ fontSize: 12, whiteSpace: 'nowrap', '@container (max-width: 310px)': { display: 'none' } }}>
              {part.count} {part.count === 1 ? 'film' : 'films'}
            </Box>
            <Box sx={{ width: 36, textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
              {Math.round((part.count / total) * 100)}%
            </Box>
          </Box>
        ))}
      </Box>
    </>
  )
}

export function StackBar({ parts, height }: { parts: StackPart[]; height: number }) {
  const total = parts.reduce((sum, part) => sum + part.count, 0)
  const used = parts
    .filter((part) => part.count > 0)
    .map((part) => ({
      ...part,
      summary: `${part.label}: ${part.count} ${part.count === 1 ? 'film' : 'films'}, ${Math.round((part.count / total) * 100)}%`,
    }))
  return (
    <MotionBox
      role="img"
      aria-label={used.map((part) => part.summary).join('. ')}
      initial={{ clipPath: 'inset(0% 100% 0% 0%)' }}
      animate={{ clipPath: 'inset(0% 0% 0% 0%)' }}
      transition={{ delay: 0.8, duration: 0.8, ease: 'easeOut' }}
      sx={{ display: 'flex', gap: '3px', height, borderRadius: `${height / 3.5}px`, overflow: 'hidden' }}
    >
      {used.map((part) => (
        <Hint key={part.label} title={part.summary}>
          <Box
            sx={{
              flex: `${part.count} 0 0`,
              minWidth: 4,
              bgcolor: part.color,
              transition: 'filter 0.15s',
              '&:hover': { filter: 'brightness(1.15)' },
            }}
          />
        </Hint>
      ))}
    </MotionBox>
  )
}
