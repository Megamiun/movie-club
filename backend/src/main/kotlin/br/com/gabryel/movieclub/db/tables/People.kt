package br.com.gabryel.movieclub.db.tables

import org.jetbrains.exposed.v1.core.dao.id.UuidTable
import org.jetbrains.exposed.v1.datetime.timestamp

/** A director/creator credited on a Movie/Episode/Series, deduplicated by [tmdbId] or, failing that, [imdbId]
 * (see [br.com.gabryel.movieclub.db.repositories.PersonRepository.findOrCreate]). Both nullable and unique --
 * Postgres treats multiple `NULL`s as distinct, so rows with neither id yet resolved don't collide. */
object People : UuidTable("people") {
    val name = varchar("name", 512)
    val imdbId = varchar("imdb_id", 16).uniqueIndex().nullable()
    val tmdbId = varchar("tmdb_id", 16).uniqueIndex().nullable()
    val createdAt = timestamp("created_at")
}
