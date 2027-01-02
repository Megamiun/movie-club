package br.com.gabryel.movieclub.db.repositories.dto

import br.com.gabryel.movieclub.db.MediaItemType
import java.math.BigDecimal
import kotlin.time.Instant
import kotlin.uuid.Uuid

/** Flattened join of the `WatchlistEntries` pick row and the [MediaItemRow] it references, same shape
 * convention as [MovieRow]/[SeriesRow]. [mediaItemId] lets callers check "is this already on the watchlist"
 * without a second lookup. [originalLanguage]/[translations] aren't part of the join itself -- filled in
 * separately via [MovieRepository]/[SeriesRepository.findCatalogTitleInfoByMediaItemIds], since an entry has
 * no Movie/Series pick to source them from. No `displayTitlePreference`/`customTitle`/`displayLanguageCode`
 * either -- an entry has no per-pick storage for overrides, so its title always resolves as ORIGINAL. */
data class WatchlistEntryRow(
    val id: Uuid,
    val clubId: Uuid,
    val memberId: Uuid,
    val mediaItemId: Uuid,
    val type: MediaItemType,
    val title: String,
    val imdbId: String,
    val tmdbId: String? = null,
    val year: Int? = null,
    val posterUrl: String? = null,
    val imdbRating: BigDecimal? = null,
    val originalLanguage: String? = null,
    val translations: List<Translation> = emptyList(),
    val originCountry: List<String>? = null,
    val position: Int,
    val createdAt: Instant,
)
