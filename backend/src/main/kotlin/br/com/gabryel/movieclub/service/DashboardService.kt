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

/** [movieId] is the pick's own id ([MovieRow.id]), the same id every other movie-scoped route/response uses.
 * Carries the same raw title fields [MovieRow] does (minus [MovieRow.translations], deliberately -- see
 * [toHighlight]) rather than a pre-resolved string, so the frontend can run its one real title resolution,
 * `resolveTitle` (`frontend/src/utils/title.ts`), the same way it does for every other movie reference in the
 * app -- a dashboard highlight is still a movie title a club may have a custom title/language preference for. */
data class MovieHighlight(
    val movieId: Uuid,
    val originalTitle: String,
    val originalLanguage: String? = null,
    val customTitle: String? = null,
    val displayTitlePreference: DisplayTitlePreference,
    val displayLanguageCode: String? = null,
    val detail: String? = null,
)

/** One category's slice of a distribution (a genre, a country, a release year, a rating option, an IMDb band) --
 * [movies] is kept alongside the bare [count] since every caller already has the grouped list in hand before
 * counting it, and several sub-issues' ACs ask for an optional per-category title list on top of the number. */
data class Bucket(val label: String, val count: Int, val movies: List<MovieHighlight>)

data class MemberProfile(
    val memberId: Uuid,
    val displayName: String,
    val color: String? = null,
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

private const val NO_IMDB_RATING_LABEL = "No IMDb rating"
private val IMDB_BANDS = listOf("8.0+" to BigDecimal("8.0"), "7.0-7.9" to BigDecimal("7.0"), "6.0-6.9" to BigDecimal("6.0"))

class DashboardService(
    private val meetingRepository: MeetingRepository,
    private val meetingService: MeetingService,
    private val clubService: ClubService,
) {
    fun getDashboard(clubId: Uuid, actingMemberId: Uuid, from: LocalDate? = null, to: LocalDate? = null): DashboardStats {
        clubService.requireMembership(clubId, actingMemberId)

        // Movies only -- series/episodes have a different (per-global-entity, not per-pick) review model and no
        // series-level runtime/genre, so every chart below is built from movie picks alone.
        val picks = meetingService.loadPicks(meetingRepository.listByClubInRange(clubId, from, to)).flatMap { it.movies }
        val movies = picks.map { it.movie }
        val scales = clubService.getRatingScales(clubId, actingMemberId)
        val qualityOptions = scales.find { it.type == QUALITY }?.options.orEmpty().sortedBy { it.position }
        val sentimentOptions = scales.find { it.type == SENTIMENT }?.options.orEmpty().sortedBy { it.position }
        val roster = clubService.getClub(clubId, actingMemberId).members

        val (longest, shortest) = runtimeExtremes(movies)
        val (highestImdb, lowestImdb) = imdbExtremes(movies)

        return DashboardStats(
            movieCount = movies.size,
            totalRuntimeMinutes = movies.sumOf { it.runtimeMinutes ?: 0 },
            averageRuntimeMinutes = average(movies.mapNotNull { it.runtimeMinutes?.toDouble() }),
            longestMovies = longest,
            shortestMovies = shortest,
            genreCounts = bucketsByMultiValue(movies) { it.genre },
            countryCounts = bucketsByMultiValue(movies) { it.originCountry },
            releaseYearBuckets = bucketsBySingleValue(movies) { it.year?.toString() }.sortedBy { it.label },
            // A review that skipped quality/sentiment contributes no data point to that scale's distribution --
            // neither surfaces its own "unrated" bucket, since an opinion simply never given isn't a rating value.
            qualityDistribution = ratingDistribution(picks, qualityOptions) { it.qualityOptionId },
            sentimentDistribution = ratingDistribution(picks, sentimentOptions) { it.sentimentOptionId },
            imdbBuckets = imdbBuckets(movies),
            averageImdbRating = average(movies.mapNotNull { it.imdbRating?.toDouble() }),
            highestImdbMovies = highestImdb,
            lowestImdbMovies = lowestImdb,
            memberProfiles = roster.map { member -> buildMemberProfile(member, picks, qualityOptions) },
            unanimousTopPicks = unanimousTopPicks(picks, qualityOptions),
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
        // "Concentration of top ratings" (#10's AC) reads as the scale's two best positions, not just the single best.
        val topTierPositions = qualityOptions.sortedBy { it.position }.take(2).map { it.position }.toSet()

        val myRatedMovies = picks.mapNotNull { pick ->
            val myReview = pick.reviews.firstOrNull { it.memberId == member.memberId }
            val position = myReview?.qualityOptionId?.let { positionByOptionId[it] } ?: return@mapNotNull null
            pick.movie to position
        }

        val pickedMovies = picks.map { it.movie }.filter { it.chosenById == member.memberId }
        val genreGoodness = myRatedMovies
            .flatMap { (movie, position) -> (movie.genre ?: emptyList()).distinct().map { it to position } }
            .groupBy({ it.first }) { it.second }
            .mapValues { (_, positions) -> positions.count { it in topTierPositions }.toDouble() / positions.size }

        return MemberProfile(
            memberId = member.memberId,
            displayName = member.name,
            color = member.color,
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
        // Per member review, not per movie -- unlike the issues' own mockup math (which implicitly assumes one
        // rating per movie), this app's domain model has one independent rating per member per movie, so a movie
        // watched by 3 members contributes 3 data points here, not 1. Reviews that left this scale blank
        // contribute nothing at all (no "unrated" bucket) -- see getDashboard's comment.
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
        val rated = bandOrder.map { band -> Bucket(band, byBand[band]?.size ?: 0, byBand[band]?.map { it.toHighlight() }.orEmpty()) }
        val unrated = movies.filter { it.imdbRating == null }.map { it.toHighlight() }
        return if (unrated.isEmpty()) rated else rated + Bucket(NO_IMDB_RATING_LABEL, unrated.size, unrated)
    }

    private fun runtimeExtremes(movies: List<MovieRow>): Pair<List<MovieHighlight>, List<MovieHighlight>> {
        val withRuntime = movies.filter { it.runtimeMinutes != null }
        if (withRuntime.isEmpty()) return emptyList<MovieHighlight>() to emptyList()
        val max = withRuntime.maxOf { it.runtimeMinutes!! }
        val min = withRuntime.minOf { it.runtimeMinutes!! }
        return withRuntime.filter { it.runtimeMinutes == max }.map { it.toHighlight("${it.runtimeMinutes} min") } to
            withRuntime.filter { it.runtimeMinutes == min }.map { it.toHighlight("${it.runtimeMinutes} min") }
    }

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
        return moviesByLabel.map { (label, bucketMovies) -> Bucket(label, bucketMovies.size, bucketMovies.map { it.toHighlight() }) }
            .sortedByDescending { it.count }
    }

    private fun bucketsBySingleValue(movies: List<MovieRow>, value: (MovieRow) -> String?): List<Bucket> =
        movies.mapNotNull { movie -> value(movie)?.let { it to movie } }
            .groupBy({ it.first }) { it.second }
            .map { (label, bucketMovies) -> Bucket(label, bucketMovies.size, bucketMovies.map { it.toHighlight() }) }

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

    // No [MovieRow.translations] here, deliberately -- the same movie highlight shows up across several buckets
    // at once (genre, country, quality/sentiment option, IMDb band), and a translations list can run to ~80
    // entries; shipping it per-occurrence would bloat the payload for highlights that mostly never render a
    // title at all (see DashboardPage.tsx -- only longest/shortest/top/bottom/oldest/newest/unanimous-pick ever
    // do). The frontend backfills it lazily, on demand, only for the few it actually renders -- the same
    // `useTranslations`/`moviesApi.getTranslations(movieId)` path MeetingsPage/CalendarPage already use.
    private fun MovieRow.toHighlight(detail: String? = null) = MovieHighlight(
        movieId = id,
        originalTitle = originalTitle,
        originalLanguage = originalLanguage,
        customTitle = customTitle,
        displayTitlePreference = displayTitlePreference,
        displayLanguageCode = displayLanguageCode,
        detail = detail,
    )
}
