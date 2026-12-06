package br.com.gabryel.movieclub.db.tables

import br.com.gabryel.movieclub.db.MediaItemType
import org.jetbrains.exposed.v1.core.dao.id.UuidTable
import org.jetbrains.exposed.v1.datetime.timestamp

/** Universal handle for anything sourced from TMDB, deduplicated by [imdbId] -- created only by a successful TMDB
 * lookup, never from freeform input. Movie/Series catalog rows each carry a `mediaItemId` pointing here as a
 * shared cross-type reference point (e.g. for Watchlist), not a replacement for their own richer columns. */
object MediaItems : UuidTable("media_items") {
    val type = enumerationByName<MediaItemType>("type", 16)
    val imdbId = varchar("imdb_id", 16).uniqueIndex()
    val tmdbId = varchar("tmdb_id", 16).nullable()
    val title = varchar("title", 512)
    val year = integer("year").nullable()
    val posterUrl = varchar("poster_url", 1024).nullable()
    val imdbRating = decimal("imdb_rating", precision = 4, scale = 1).nullable()
    val createdAt = timestamp("created_at")
}
