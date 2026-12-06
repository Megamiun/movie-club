package br.com.gabryel.movieclub.db.repositories.dto

import br.com.gabryel.movieclub.db.DisplayTitlePreference
import kotlinx.datetime.LocalDate
import java.math.BigDecimal
import kotlin.time.Instant
import kotlin.uuid.Uuid

/** Global episode catalog row, deduplicated by ([seasonId], [number]) -- shared by every club following that
 * series. Meeting assignment isn't a field here -- see `EpisodeRepository.assignToMeeting`. */
data class EpisodeRow(
    val id: Uuid,
    val seasonId: Uuid,
    val number: Int,
    val title: String? = null,
    val airDate: LocalDate? = null,
    val overview: String? = null,
    val runtimeMinutes: Int? = null,
    val director: String? = null,
    val directorImdbId: String? = null,
    val imdbId: String? = null,
    val imdbRating: BigDecimal? = null,
    val metadataFetchedAt: Instant? = null,
    val mediaItemId: Uuid? = null,
)

/** Just enough of the series to resolve [EpisodeSearchRow]'s display title client-side (mirrors frontend's
 * `resolveTitle`), not the full [SeriesRow]. Resolution must stay client-side to honor the club's language
 * preferences -- a prior server-side shortcut (`customTitle ?: originalTitle`) silently skipped that. */
data class EpisodeSearchSeriesTitle(
    val originalTitle: String,
    val originalLanguage: String? = null,
    val translations: List<Translation>,
    val customTitle: String? = null,
    val displayTitlePreference: DisplayTitlePreference,
    val displayLanguageCode: String? = null,
)

/** [EpisodeRow] plus the season number and series title info needed to label it in a search result. */
data class EpisodeSearchRow(
    val episode: EpisodeRow,
    val seasonNumber: Int,
    val series: EpisodeSearchSeriesTitle,
)

data class EpisodeReviewRow(
    val episodeId: Uuid,
    val memberId: Uuid,
    val qualityOptionId: Uuid? = null,
    val sentimentOptionId: Uuid? = null,
    val comment: String? = null,
)

/** Non-user-entered fields TMDB fills on an episode -- unlike Movie/Series, an episode has no title split, so
 * `title` stays whatever the user/CSV entered. See
 * [br.com.gabryel.movieclub.service.tmdb.TmdbEpisodeDetails.toMetadata]. */
data class TmdbEpisodeMetadata(
    val airDate: LocalDate? = null,
    val overview: String? = null,
    val runtimeMinutes: Int? = null,
    val directorPersonId: Uuid? = null,
    val imdbId: String? = null,
    val imdbRating: BigDecimal? = null,
    val metadataFetchedAt: Instant? = null,
)
