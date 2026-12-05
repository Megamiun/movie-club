import { Box, Typography } from '@mui/material'

interface Props {
  message: string
}

/** One friendly empty-state look, reused by every dashboard card instead of each writing its own -- satisfies the
 * "Estado Vazio" AC uniformly across every chart/card in the dashboard. */
export function EmptyState({ message }: Props) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', py: 4, color: 'text.secondary' }}>
      <Typography variant="body2">{message}</Typography>
    </Box>
  )
}
