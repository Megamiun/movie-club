package br.com.gabryel.movieclub.db.repositories.dto

import br.com.gabryel.movieclub.db.DisplayTitlePreference
import kotlinx.datetime.LocalDate
import java.math.BigDecimal
import kotlin.time.Instant
import kotlin.uuid.Uuid

/** Flattened join of the global `Series` catalog row and the per-club `ClubSeries` pick row. [id] is the pick's
 * id (what routes key off), not the catalog row's. [globalSeriesId] is the catalog row's id, needed to resolve
 * Season/Episode and reviews (per member per global series, not per pick). */
data class SeriesRow(
    val id: Uuid,
    val globalSeriesId: Uuid,
    val clubId: Uuid,
    val chosenById: Uuid,
    val imdbId: String,
    val tmdbId: String? = null,
    val originalTitle: String,
    val originalLanguage: String? = null,
    val translations: List<Translation>,
    val customTitle: String? = null,
    val displayTitlePreference: DisplayTitlePreference,
    val displayLanguageCode: String? = null,
    val year: Int? = null,
    val genre: List<String>? = null,
    val originCountry: List<String>? = null,
    val productionCountries: List<String>? = null,
    val imdbRating: BigDecimal? = null,
    val creator: String? = null,
    val posterS3Key: String? = null,
    val posterUrl: String? = null,
    val status: String? = null,
    val metadataFetchedAt: Instant? = null,
    val mediaItemId: Uuid? = null,
    val createdAt: Instant,
)

/** The global `series` catalog row on its own -- no club pick, so no chooser, custom title, or per-club display
 * preference. Used by the club-agnostic series detail read. */
data class SeriesCatalogRow(
    val globalSeriesId: Uuid,
    val imdbId: String,
    val tmdbId: String? = null,
    val originalTitle: String,
    val originalLanguage: String? = null,
    val translations: List<Translation>,
    val year: Int? = null,
    val genre: List<String>? = null,
    val originCountry: List<String>? = null,
    val productionCountries: List<String>? = null,
    val imdbRating: BigDecimal? = null,
    val creator: String? = null,
    val posterUrl: String? = null,
    val status: String? = null,
    val mediaItemId: Uuid? = null,
)

/** Keyed by the *global* series id + member -- one review per member per series, regardless of which club's pick
 * they watched it through. */
data class SeriesReviewRow(
    val seriesId: Uuid,
    val memberId: Uuid,
    val qualityOptionId: Uuid? = null,
    val sentimentOptionId: Uuid? = null,
    val comment: String? = null,
)

/** Non-user-entered fields the global `series` catalog row stores -- same rationale as [TmdbMovieMetadata],
 * including [imdbRating] sourced from OMDb rather than TMDB. See
 * [br.com.gabryel.movieclub.service.tmdb.TmdbTvDetails.toMetadata]. */
data class TmdbSeriesMetadata(
    val tmdbId: String? = null,
    val originalTitle: String,
    val originalLanguage: String? = null,
    val translations: List<Translation>,
    val year: Int? = null,
    val releaseDate: LocalDate? = null,
    val genre: List<String>? = null,
    val originCountry: List<String>? = null,
    val productionCountries: List<String>? = null,
    val imdbRating: BigDecimal? = null,
    val creatorPersonId: Uuid? = null,
    val status: String? = null,
    val metadataFetchedAt: Instant? = null,
)
