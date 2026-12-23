package br.com.gabryel.movieclub.db.repositories.exposed

import br.com.gabryel.movieclub.db.repositories.PersonalRankRepository
import br.com.gabryel.movieclub.db.repositories.dto.PersonalMovieRankRow
import br.com.gabryel.movieclub.db.tables.PersonalRankMovies
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.transactions.transaction
import org.jetbrains.exposed.v1.jdbc.upsert
import kotlin.uuid.Uuid

class ExposedPersonalRankRepository : PersonalRankRepository {
    override fun listMovieRanks(clubId: Uuid, memberId: Uuid): List<PersonalMovieRankRow> = transaction {
        PersonalRankMovies.selectAll()
            .where { (PersonalRankMovies.clubId eq clubId) and (PersonalRankMovies.memberId eq memberId) }
            .map { PersonalMovieRankRow(it[PersonalRankMovies.movieId].value, it[PersonalRankMovies.position]) }
    }

    override fun saveMovieRanks(clubId: Uuid, memberId: Uuid, positions: Map<Uuid, Int>) {
        transaction {
            positions.forEach { (movieId, position) ->
                PersonalRankMovies.upsert(
                    PersonalRankMovies.clubId,
                    PersonalRankMovies.memberId,
                    PersonalRankMovies.movieId,
                    onUpdate = { it[PersonalRankMovies.position] = position },
                ) {
                    it[PersonalRankMovies.clubId] = clubId
                    it[PersonalRankMovies.memberId] = memberId
                    it[PersonalRankMovies.movieId] = movieId
                    it[PersonalRankMovies.position] = position
                }
            }
        }
    }
}
