import { Box, Typography } from '@mui/material'

interface Props {
  message: string
}

/** One shared empty-state look, reused by every dashboard card instead of each writing its own. */
export function EmptyState({ message }: Props) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', py: 4, color: 'text.secondary' }}>
      <Typography variant="body2">{message}</Typography>
    </Box>
  )
}
