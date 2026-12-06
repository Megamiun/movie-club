package br.com.gabryel.movieclub.db.repositories.dto

import java.math.BigDecimal
import kotlin.time.Instant
import kotlin.uuid.Uuid

/** One catalog row (Movie/Series/Episode) eligible for the nightly metadata-refresh job -- just enough to
 * re-fetch its metadata and sort it by priority (unreleased-last, no-rating-first, oldest-fetched; see
 * `MetadataRefreshJob`). [tmdbId] is null for Episodes (no standalone TMDB id) and for a not-yet-matched
 * Movie/Series. [isUnreleased] is precomputed per-repository since it must survive the merge across all three
 * types' result lists, after which the per-type SQL `ORDER BY` no longer applies. */
data class RefreshCandidateRow(
    val id: Uuid,
    val imdbId: String,
    val tmdbId: String? = null,
    val imdbRating: BigDecimal? = null,
    val metadataFetchedAt: Instant? = null,
    val isUnreleased: Boolean = false,
)
