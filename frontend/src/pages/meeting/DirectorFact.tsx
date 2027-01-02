import { ImdbLink } from '../../components/ImdbLink'
import { Fact } from './Fact'

export function DirectorFact({ name, imdbId }: { name: string | null; imdbId: string | null }) {
  return (
    <Fact label="Director">
      {name && imdbId ? (
        <ImdbLink imdbId={imdbId} kind="name" variant="text">
          {name}
        </ImdbLink>
      ) : (
        name
      )}
    </Fact>
  )
}
