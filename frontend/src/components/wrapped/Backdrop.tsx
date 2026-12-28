import { Box } from '@mui/material'
import { keyframes } from '@mui/material/styles'
import { posterAt } from './units'

const driftA = keyframes`
  from { transform: translate(-12%, -8%) scale(1); }
  to { transform: translate(14%, 12%) scale(1.25); }
`
const driftB = keyframes`
  from { transform: translate(12%, 10%) scale(1.2); }
  to { transform: translate(-14%, -10%) scale(1); }
`
const slowZoom = keyframes`
  from { transform: scale(1.15); }
  to { transform: scale(1.4); }
`

const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .6 0'/></filter><rect width='160' height='160' filter='url(#n)'/></svg>",
)}")`

const still = { '@media (prefers-reduced-motion: reduce)': { animation: 'none' } }

export function Backdrop({ colors, posterUrl }: { colors: [string, string]; posterUrl?: string }) {
  return (
    <Box aria-hidden sx={{ position: 'absolute', inset: 0, overflow: 'hidden', bgcolor: '#0c0a14' }}>
      {posterUrl && (
        <Box
          component="img"
          src={posterAt(posterUrl, 185)}
          alt=""
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            filter: 'blur(22px) saturate(1.3)',
            opacity: 0.45,
            animation: `${slowZoom} 14s ease-out forwards`,
            ...still,
          }}
        />
      )}
      {colors.map((color, index) => (
        <Box
          key={index}
          sx={{
            position: 'absolute',
            width: '130%',
            height: '80%',
            left: '-15%',
            [index === 0 ? 'top' : 'bottom']: '-15%',
            background: `radial-gradient(closest-side, ${color}${posterUrl ? '55' : '80'}, transparent)`,
            animation: `${index === 0 ? driftA : driftB} 16s ease-in-out infinite alternate`,
            ...still,
          }}
        />
      ))}
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(rgba(12, 10, 20, 0.55), rgba(12, 10, 20, 0.25) 45%, rgba(12, 10, 20, 0.7))',
        }}
      />
      <Box sx={{ position: 'absolute', inset: 0, backgroundImage: GRAIN, opacity: 0.1 }} />
    </Box>
  )
}
