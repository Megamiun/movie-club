import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import { Button, Typography } from '@mui/material'

/** The watch link is free text: a web page, a magnet link, or just a service's name. */
export function WatchLink({ value }: { value: string }) {
  const link = value.trim()
  const href = /^(https?:\/\/|magnet:)/i.test(link) ? link : /^www\./i.test(link) ? `https://${link}` : null

  if (!href) {
    return (
      <Typography variant="body2" color="text.secondary">
        Watch on {link}
      </Typography>
    )
  }
  return (
    <Button
      size="small"
      variant="outlined"
      href={href}
      target="_blank"
      rel="noreferrer"
      startIcon={<PlayArrowIcon />}
      sx={{ py: 0 }}
    >
      Watch
    </Button>
  )
}
