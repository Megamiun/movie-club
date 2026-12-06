package br.com.gabryel.movieclub.db.repositories

import br.com.gabryel.movieclub.db.MediaItemType
import br.com.gabryel.movieclub.db.repositories.dto.MediaItemRow
import java.math.BigDecimal
import kotlin.uuid.Uuid

interface MediaItemRepository {
    /** Finds the [MediaItemRow] for [imdbId] if one already exists (from any type, any caller), refreshing it
     * with the given fields; otherwise creates it. Overwriting on a repeat call is harmless since the same
     * `imdbId` always yields the same canonical TMDB response. */
    fun findOrCreate(
        type: MediaItemType,
        imdbId: String,
        title: String,
        tmdbId: String? = null,
        year: Int? = null,
        posterUrl: String? = null,
        imdbRating: BigDecimal? = null,
    ): MediaItemRow

    fun findById(id: Uuid): MediaItemRow?

    /** Every MediaItem site-wide -- used by the site-admin panel, since MediaItem is already the one place both
     * Movie and Series are deduplicated to a single row. */
    fun listAll(): List<MediaItemRow>
}
