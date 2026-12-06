package br.com.gabryel.movieclub.db.repositories

import br.com.gabryel.movieclub.db.repositories.dto.WatchlistEntryRow
import kotlin.uuid.Uuid

interface WatchlistRepository {
    /** [WatchlistEntryRow.position] is one past the highest existing position for ([clubId], [memberId]) --
     * movies and series share one ordering, not separate ones per type. */
    fun create(clubId: Uuid, memberId: Uuid, mediaItemId: Uuid): WatchlistEntryRow

    fun findById(id: Uuid): WatchlistEntryRow?

    fun findByClubMemberAndMediaItem(clubId: Uuid, memberId: Uuid, mediaItemId: Uuid): WatchlistEntryRow?

    fun listByClub(clubId: Uuid): List<WatchlistEntryRow>

    fun updatePosition(id: Uuid, position: Int): WatchlistEntryRow

    fun delete(id: Uuid)

    /** Keyed by `imdb_id` rather than `mediaItemId` so callers like `SeriesRow` (no `mediaItemId` of its own)
     * don't need one just for this check. */
    fun existsByClubAndMediaItemImdbId(clubId: Uuid, imdbId: String): Boolean
}
