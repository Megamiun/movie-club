package br.com.gabryel.movieclub.db.tables

import org.jetbrains.exposed.v1.core.Table

object PersonalRankMovies : Table("personal_rank_movies") {
    val clubId = reference("club_id", Clubs)
    val memberId = reference("member_id", Members)
    val movieId = reference("movie_id", Movies)
    val position = integer("position")

    override val primaryKey = PrimaryKey(clubId, memberId, movieId)
}
