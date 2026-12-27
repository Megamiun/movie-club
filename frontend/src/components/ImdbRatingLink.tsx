import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import { Link, Tooltip } from '@mui/material'

export function ImdbRatingLink({ rating, imdbId }: { rating: string | null; imdbId: string | null }) {
  if (!rating) return <>—</>
  if (!imdbId) return <>{rating}</>
  return (
    <Tooltip title="Open on IMDb">
      <Link
        href={`https://www.imdb.com/title/${imdbId}/`}
        target="_blank"
        rel="noreferrer"
        underline="hover"
        color="inherit"
        onClick={(e) => e.stopPropagation()}
        sx={{ whiteSpace: 'nowrap' }}
      >
        {rating} <OpenInNewIcon sx={{ fontSize: '0.875em', verticalAlign: 'middle' }} />
      </Link>
    </Tooltip>
  )
}
