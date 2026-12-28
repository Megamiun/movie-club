import { Box } from '@mui/material'
import { Link } from 'react-router-dom'
import { MotionBox } from './MotionBox'
import type { SceneDetail } from './story'

export function SceneDetails({ title, items }: { title: string; items: SceneDetail[] }) {
  return (
    <MotionBox
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: 0.6 }}
      sx={{
        maxHeight: 'calc(100dvh - 96px)',
        overflowY: 'auto',
        p: 2.5,
        borderRadius: 3,
        bgcolor: 'rgba(12, 10, 20, 0.6)',
      }}
    >
      <Box component="h2" sx={{ m: 0, mb: 1, fontSize: 16 }}>
        {title}
      </Box>
      <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', fontSize: 14 }}>
        {items.map((item, index) => (
          <Box
            component="li"
            key={index}
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 2,
              py: 0.75,
              borderTop: index > 0 ? '1px solid rgba(255, 255, 255, 0.12)' : 0,
              '& a': { color: 'inherit' },
            }}
          >
            <span>{item.to ? <Link to={item.to}>{item.text}</Link> : item.text}</span>
            {item.value && (
              <Box sx={{ flexShrink: 0, maxWidth: '58%', textAlign: 'right', whiteSpace: 'pre-line' }}>
                {item.value}
              </Box>
            )}
          </Box>
        ))}
      </Box>
    </MotionBox>
  )
}
