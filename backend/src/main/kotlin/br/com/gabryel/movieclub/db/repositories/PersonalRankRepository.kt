package br.com.gabryel.movieclub.db.repositories

import br.com.gabryel.movieclub.db.repositories.dto.PersonalMovieRankRow
import kotlin.uuid.Uuid

interface PersonalRankRepository {
    fun listMovieRanks(clubId: Uuid, memberId: Uuid): List<PersonalMovieRankRow>

    /** Upserts the stored position of each movie in [positions] for ([clubId], [memberId]). */
    fun saveMovieRanks(clubId: Uuid, memberId: Uuid, positions: Map<Uuid, Int>)
}
