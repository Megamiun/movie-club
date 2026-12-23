package br.com.gabryel.movieclub.db.repositories.dto

import br.com.gabryel.movieclub.db.DisplayTitlePreference
import kotlinx.datetime.LocalDate
import java.math.BigDecimal
import kotlin.time.Instant
import kotlin.uuid.Uuid

/** Flattened join of the global `Movies` catalog row and the per-meeting `MeetingMovies` pick row. [id] is the
 * pick's id (what routes key off), not the catalog row's -- the same movie picked at two meetings yields two
 * [MovieRow]s. [globalMovieId] is the catalog row's id (mirrors [SeriesRow.globalSeriesId]); reviews key off
 * *this*, since a rating is per member per global movie, not per pick. */
data class MovieRow(
    val id: Uuid,
    val globalMovieId: Uuid,
    val meetingId: Uuid,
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
    val director: String? = null,
    val directorImdbId: String? = null,
    val runtimeMinutes: Int? = null,
    val genre: List<String>? = null,
    val originCountry: List<String>? = null,
    val productionCountries: List<String>? = null,
    val imdbRating: BigDecimal? = null,
    val posterS3Key: String? = null,
    val posterUrl: String? = null,
    val watchLink: String? = null,
    val metadataFetchedAt: Instant? = null,
    val mediaItemId: Uuid? = null,
    val createdAt: Instant,
)

/** [movieId] is the *global* catalog row's id ([MovieRow.globalMovieId]), not a pick's id -- one review per
 * member per global movie, shared across every pick, same posture as [SeriesReviewRow]/[SeasonReviewRow]/
 * [EpisodeReviewRow]. */
data class MovieReviewRow(
    val movieId: Uuid,
    val memberId: Uuid,
    val qualityOptionId: Uuid? = null,
    val sentimentOptionId: Uuid? = null,
    val comment: String? = null,
) {
    fun hasRating(): Boolean = qualityOptionId != null || sentimentOptionId != null
}

/** Non-user-entered fields the global `movies` catalog row stores. See
 * [br.com.gabryel.movieclub.service.tmdb.TmdbMovieDetails.toMetadata]. [imdbRating] is the one field NOT sourced
 * from TMDB -- TMDB has no IMDB rating, so it's fetched from OMDb and merged in before this reaches the
 * repository. */
data class TmdbMovieMetadata(
    val tmdbId: String? = null,
    val originalTitle: String,
    val originalLanguage: String? = null,
    val translations: List<Translation>,
    val year: Int? = null,
    val releaseDate: LocalDate? = null,
    val directorPersonId: Uuid? = null,
    val runtimeMinutes: Int? = null,
    val genre: List<String>? = null,
    val originCountry: List<String>? = null,
    val productionCountries: List<String>? = null,
    val imdbRating: BigDecimal? = null,
    val metadataFetchedAt: Instant? = null,
)
