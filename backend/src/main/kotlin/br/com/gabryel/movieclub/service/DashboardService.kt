package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.DisplayTitlePreference
import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.RatingScaleType.SENTIMENT
import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.RatingOptionRow
import kotlinx.datetime.LocalDate
import java.math.BigDecimal
import kotlin.uuid.Uuid

/** [movieId] is the pick's own id ([MovieRow.id]). Carries the same raw title fields [MovieRow] does (minus
 * [MovieRow.translations] -- see [toHighlight]) rather than a pre-resolved string, so the frontend runs its usual
 * `resolveTitle` on it like any other movie reference. */
data class MovieHighlight(
    val movieId: Uuid,
    val originalTitle: String,
    val originalLanguage: String? = null,
    val customTitle: String? = null,
    val displayTitlePreference: DisplayTitlePreference,
    val displayLanguageCode: String? = null,
    val chosenById: Uuid? = null,
    val detail: String? = null,
)

/** One category's slice of a distribution (a genre, a country, a release year, a rating option, an IMDb band). */
data class Bucket(val label: String, val count: Int, val movies: List<MovieHighlight>, val chooserCounts: List<ChooserCount> = emptyList())

data class ChooserCount(val memberId: Uuid, val count: Int)

data class MemberProfile(
    val memberId: Uuid,
    val displayName: String,
    val color: String? = null,
    val photoUrl: String? = null,
    val topQualityMovies: List<MovieHighlight>,
    val bottomQualityMovies: List<MovieHighlight>,
    val mostPickedGenres: List<String>,
    val bestLikedGenres: List<String>,
)

data class UnanimousPick(val movie: MovieHighlight, val raterCount: Int)

data class DashboardStats(
    val movieCount: Int,
    val totalRuntimeMinutes: Int,
    val averageRuntimeMinutes: Double? = null,
    val chosenMovieCount: Int? = null,
    val chosenRuntimeMinutes: Int? = null,
    val longestMovies: List<MovieHighlight>,
    val shortestMovies: List<MovieHighlight>,
    val genreCounts: List<Bucket>,
    val countryCounts: List<Bucket>,
    val releaseYearBuckets: List<Bucket>,
    val qualityDistribution: List<Bucket>,
    val sentimentDistribution: List<Bucket>,
    val imdbBuckets: List<Bucket>,
    val averageImdbRating: Double? = null,
    val highestImdbMovies: List<MovieHighlight>,
    val lowestImdbMovies: List<MovieHighlight>,
    val memberProfiles: List<MemberProfile>,
    val unanimousTopPicks: List<UnanimousPick>,
)

/** A single well-liked movie would otherwise make its genre a "favorite" with a perfect score. */
private const val MIN_RATED_FOR_FAVORITE_GENRE = 3
private const val NO_IMDB_RATING_LABEL = "No IMDb rating"
private val IMDB_BANDS = listOf("8.0+" to BigDecimal("8.0"), "7.0-7.9" to BigDecimal("7.0"), "6.0-6.9" to BigDecimal("6.0"))

class DashboardService(
    private val meetingRepository: MeetingRepository,
    private val meetingService: MeetingService,
    private val clubService: ClubService,
) {
    fun getDashboard(
        clubId: Uuid,
        viewerMemberId: Uuid?,
        from: LocalDate? = null,
        to: LocalDate? = null,
        includeUnrated: Boolean = false,
        memberId: Uuid? = null,
    ): DashboardStats {
        val scope = clubService.readScope(clubId, viewerMemberId)

        // Movies only -- series/episodes have a different, per-global-entity review model and no series-level runtime/genre.
        // A movie counts as watched only once someone has rated it; `includeUnrated` lifts that to include scheduled-but-unwatched picks.
        // Reviews the viewer can't see are dropped up front, so every rating-derived figure below only counts visible opinions.
        // A member's own view keeps only the movies they rated (plus their own unrated picks with `includeUnrated`) and only
        // their own reviews, so every figure reads as "theirs", and what they chose is always part of the total.
        val periodPicks = meetingService.loadPicks(meetingRepository.listByClubInRange(clubId, from, to)).flatMap { it.movies }
        val picks = periodPicks
            .filter { includeUnrated || it.reviews.any { review -> review.hasRating() } }
            .filter {
                memberId == null ||
                    (includeUnrated && it.movie.chosenById == memberId) ||
                    it.reviews.any { review -> review.memberId == memberId && review.hasRating() }
            }
            .map { pick ->
                pick.copy(
                    reviews = pick.reviews.filter {
                        scope.canSeeReviewsOf(it.memberId) &&
                            (memberId == null || it.memberId == memberId)
                    },
                )
            }
        val movies = picks.map { it.movie }
        val scales = clubService.getRatingScales(clubId, viewerMemberId)
        val qualityOptions = scales.find { it.type == QUALITY }?.options.orEmpty().sortedBy { it.position }
        val sentimentOptions = scales.find { it.type == SENTIMENT }?.options.orEmpty().sortedBy { it.position }
        val roster = clubService.getClub(clubId, viewerMemberId).members.filter { memberId == null || it.memberId == memberId }

        val chosenMovies = if (memberId == null) movies else movies.filter { it.chosenById == memberId }
        val (longest, shortest) = runtimeExtremes(chosenMovies)
        val (highestImdb, lowestImdb) = imdbExtremes(chosenMovies)

        return DashboardStats(
            movieCount = movies.size,
            totalRuntimeMinutes = movies.sumOf { it.runtimeMinutes ?: 0 },
            chosenMovieCount = if (memberId == null) null else chosenMovies.size,
            chosenRuntimeMinutes = if (memberId == null) null else chosenMovies.sumOf { it.runtimeMinutes ?: 0 },
            averageRuntimeMinutes = average(chosenMovies.mapNotNull { it.knownRuntime()?.toDouble() }),
            longestMovies = longest,
            shortestMovies = shortest,
            genreCounts = bucketsByMultiValue(movies) { it.genre },
            countryCounts = bucketsByMultiValue(movies) { it.originCountry },
            releaseYearBuckets = bucketsBySingleValue(movies) { it.year?.toString() }.sortedBy { it.label },
            // A review that skipped quality/sentiment contributes no data point -- no "unrated" bucket either.
            qualityDistribution = ratingDistribution(picks, qualityOptions) { it.qualityOptionId },
            sentimentDistribution = ratingDistribution(picks, sentimentOptions) { it.sentimentOptionId },
            imdbBuckets = imdbBuckets(movies),
            averageImdbRating = average(chosenMovies.mapNotNull { it.imdbRating?.toDouble() }),
            highestImdbMovies = highestImdb,
            lowestImdbMovies = lowestImdb,
            memberProfiles = roster.map { member -> buildMemberProfile(member, picks, qualityOptions) },
            unanimousTopPicks = if (memberId == null) unanimousTopPicks(picks, qualityOptions) else emptyList(),
        )
    }

    private fun buildMemberProfile(
        member: ClubMemberDetail,
        picks: List<MeetingMoviePick>,
        qualityOptions: List<RatingOptionRow>,
    ): MemberProfile {
        val bestPosition = qualityOptions.minOfOrNull { it.position }
        val worstPosition = qualityOptions.maxOfOrNull { it.position }
        val positionByOptionId = qualityOptions.associate { it.id to it.position }
        // "Top tier" means the scale's two best positions, not just the single best.
        val topTierPositions = qualityOptions.sortedBy { it.position }.take(2).map { it.position }.toSet()

        val myRatedMovies = picks.mapNotNull { pick ->
            val myReview = pick.reviews.firstOrNull { it.memberId == member.memberId }
            val position = myReview?.qualityOptionId?.let { positionByOptionId[it] } ?: return@mapNotNull null
            pick.movie to position
        }

        val pickedMovies = picks.map { it.movie }.filter { it.chosenById == member.memberId }
        val positionsByGenre = myRatedMovies
            .flatMap { (movie, position) -> (movie.genre ?: emptyList()).distinct().map { it to position } }
            .groupBy({ it.first }) { it.second }
        val genreGoodness = positionsByGenre
            .filterValues { it.size >= MIN_RATED_FOR_FAVORITE_GENRE }
            .ifEmpty { positionsByGenre }
            .mapValues { (_, positions) -> positions.count { it in topTierPositions }.toDouble() / positions.size }

        return MemberProfile(
            memberId = member.memberId,
            displayName = member.name,
            color = member.color,
            photoUrl = member.photoUrl,
            topQualityMovies = myRatedMovies.filter { it.second == bestPosition }.map { it.first.toHighlight() },
            bottomQualityMovies = myRatedMovies.filter { it.second == worstPosition }.map { it.first.toHighlight() },
            mostPickedGenres = topLabelsByMultiValue(pickedMovies) { it.genre },
            bestLikedGenres = genreGoodness.allMaxLabels(),
        )
    }

    private fun unanimousTopPicks(picks: List<MeetingMoviePick>, qualityOptions: List<RatingOptionRow>): List<UnanimousPick> {
        val bestOptionId = qualityOptions.minByOrNull { it.position }?.id ?: return emptyList()
        return picks.mapNotNull { pick ->
            val raters = pick.reviews.filter { it.qualityOptionId != null }
            if (raters.size < 2 || raters.any { it.qualityOptionId != bestOptionId })
                null
            else
                UnanimousPick(pick.movie.toHighlight(), raters.size)
        }
    }

    private fun ratingDistribution(
        picks: List<MeetingMoviePick>,
        options: List<RatingOptionRow>,
        optionIdOf: (MovieReviewRow) -> Uuid?,
    ): List<Bucket> {
        // Per member review, not per movie -- a movie watched by 3 members contributes 3 data points here, not 1.
        val moviesByOption = options.associate { it.id to mutableListOf<MovieHighlight>() }
        for (pick in picks) {
            for (review in pick.reviews) {
                val optionId = optionIdOf(review) ?: continue
                moviesByOption[optionId]?.add(pick.movie.toHighlight())
            }
        }
        return options.map { option -> Bucket(option.label, moviesByOption[option.id]!!.size, moviesByOption[option.id]!!) }
    }

    private fun imdbBuckets(movies: List<MovieRow>): List<Bucket> {
        fun bandOf(rating: BigDecimal) = IMDB_BANDS.firstOrNull { (_, threshold) -> rating >= threshold }?.first ?: "Below 6.0"

        val byBand = movies.filter { it.imdbRating != null }.groupBy { bandOf(it.imdbRating!!) }
        val bandOrder = IMDB_BANDS.map { it.first } + "Below 6.0"
        val rated = bandOrder.map { band -> bucketOf(band, byBand[band].orEmpty()) }
        val unrated = movies.filter { it.imdbRating == null }
        return if (unrated.isEmpty()) rated else rated + bucketOf(NO_IMDB_RATING_LABEL, unrated)
    }

    private fun runtimeExtremes(movies: List<MovieRow>): Pair<List<MovieHighlight>, List<MovieHighlight>> {
        val withRuntime = movies.filter { it.knownRuntime() != null }
        if (withRuntime.isEmpty()) return emptyList<MovieHighlight>() to emptyList()
        val max = withRuntime.maxOf { it.runtimeMinutes!! }
        val min = withRuntime.minOf { it.runtimeMinutes!! }
        return withRuntime.filter { it.runtimeMinutes == max }.map { it.toHighlight("${it.runtimeMinutes} min") } to
            withRuntime.filter { it.runtimeMinutes == min }.map { it.toHighlight("${it.runtimeMinutes} min") }
    }

    /** TMDB reports a runtime it doesn't know as 0. */
    private fun MovieRow.knownRuntime() = runtimeMinutes?.takeIf { it > 0 }

    private fun imdbExtremes(movies: List<MovieRow>): Pair<List<MovieHighlight>, List<MovieHighlight>> {
        val rated = movies.filter { it.imdbRating != null }
        if (rated.isEmpty()) return emptyList<MovieHighlight>() to emptyList()
        val max = rated.maxOf { it.imdbRating!! }
        val min = rated.minOf { it.imdbRating!! }
        return rated.filter { it.imdbRating == max }.map { it.toHighlight("${it.imdbRating}") } to
            rated.filter { it.imdbRating == min }.map { it.toHighlight("${it.imdbRating}") }
    }

    private fun bucketsByMultiValue(movies: List<MovieRow>, values: (MovieRow) -> List<String>?): List<Bucket> {
        val moviesByLabel = mutableMapOf<String, MutableList<MovieRow>>()
        for (movie in movies) {
            for (label in (values(movie) ?: emptyList()).distinct()) {
                moviesByLabel.getOrPut(label) { mutableListOf() }.add(movie)
            }
        }
        return moviesByLabel.map { (label, bucketMovies) -> bucketOf(label, bucketMovies) }.sortedByDescending { it.count }
    }

    private fun bucketsBySingleValue(movies: List<MovieRow>, value: (MovieRow) -> String?): List<Bucket> =
        movies.mapNotNull { movie -> value(movie)?.let { it to movie } }
            .groupBy({ it.first }) { it.second }
            .map { (label, bucketMovies) -> bucketOf(label, bucketMovies) }

    private fun bucketOf(label: String, bucketMovies: List<MovieRow>) = Bucket(
        label,
        bucketMovies.size,
        bucketMovies.map { it.toHighlight() },
        bucketMovies.groupingBy { it.chosenById }.eachCount().map { (memberId, count) -> ChooserCount(memberId, count) },
    )

    private fun topLabelsByMultiValue(movies: List<MovieRow>, values: (MovieRow) -> List<String>?): List<String> {
        val counts = mutableMapOf<String, Int>()
        for (movie in movies) {
            for (label in (values(movie) ?: emptyList()).distinct()) counts[label] = (counts[label] ?: 0) + 1
        }
        return counts.allMaxIntLabels()
    }

    private fun Map<String, Int>.allMaxIntLabels(): List<String> {
        val max = values.maxOrNull() ?: return emptyList()
        return filterValues { it == max }.keys.sorted()
    }

    private fun Map<String, Double>.allMaxLabels(): List<String> {
        val max = values.maxOrNull() ?: return emptyList()
        return filterValues { it == max }.keys.sorted()
    }

    private fun average(values: List<Double>): Double? = if (values.isEmpty()) null else values.average()

    // Omits translations: a highlight repeats across buckets and each list can run to ~80 entries.
    private fun MovieRow.toHighlight(detail: String? = null) = MovieHighlight(
        movieId = id,
        originalTitle = originalTitle,
        originalLanguage = originalLanguage,
        customTitle = customTitle,
        displayTitlePreference = displayTitlePreference,
        displayLanguageCode = displayLanguageCode,
        chosenById = chosenById,
        detail = detail,
    )
}
