import { Link } from '@mui/material'
import { ImdbIcon } from '../../components/icons/ImdbIcon'

/** The IMDb badge and score as one link. Only the badge when there's no score yet. */
export function ImdbScore({ imdbId, rating }: { imdbId: string; rating: string | null }) {
  return (
    <Link
      href={`https://www.imdb.com/title/${imdbId}/`}
      target="_blank"
      rel="noreferrer"
      title="Open on IMDb"
      aria-label={rating ? `IMDb ${rating}` : 'Open on IMDb'}
      underline="hover"
      color="inherit"
      sx={{ whiteSpace: 'nowrap' }}
    >
      <ImdbIcon sx={{ fontSize: '1.5em', verticalAlign: 'middle', mt: '-2px', mr: rating ? 0.5 : 0 }} />
      {rating}
    </Link>
  )
}
