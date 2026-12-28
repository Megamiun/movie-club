package br.com.gabryel.movieclub.service.wrapped

import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import kotlin.uuid.Uuid

/** One member's year in the club. Every section is null or empty when the year has too little data for it. Movie ids
 * are pick ids ([MovieRow.id]) and always resolve within [movies]. [posterUrls] follow the order the movies were watched
 * in, [top] goes best first and [bottom] worst first, both out of
 * [placedMovieIds], the movies the member placed in their ranking by hand, best first. [history] has the earlier years, oldest first. */
data class WrappedStats(
    val movies: List<MovieRow>,
    val posterUrls: List<String>,
    val unratedMovieIds: List<Uuid>,
    val totals: Totals,
    val ratingHabits: RatingHabits,
    val moods: Moods? = null,
    val era: Era? = null,
    val passport: Passport? = null,
    val director: Director? = null,
    val taste: Taste? = null,
    val headVsHeart: OwnRating? = null,
    val championed: OwnRating? = null,
    val dismissed: OwnRating? = null,
    val hitMovieId: Uuid? = null,
    val flopMovieId: Uuid? = null,
    val companions: List<Companion>,
    val splits: List<Split>,
    val perfectMatchIds: List<Uuid>,
    val personality: Personality? = null,
    val placedMovieIds: List<Uuid>,
    val top: List<OwnRating>,
    val bottom: List<OwnRating>,
    val watched: List<WatchedMovie>,
    val history: List<YearSummary>,
) {
    data class Totals(
        val movieCount: Int,
        val runtimeMinutes: Int,
        val previousMovieCount: Int? = null,
        val longestMovieId: Uuid? = null,
        val shortestMovieId: Uuid? = null,
        val busiestMonth: Int? = null,
        val busiestMonthCount: Int? = null,
    )

    data class OptionCount(val optionId: Uuid, val count: Int)

    /** Every option of each scale, best first, including the ones this member never used. */
    data class RatingHabits(val quality: List<OptionCount>, val sentiment: List<OptionCount>)

    data class MonthMood(val month: Int, val movieCount: Int, val averageScore: Double)

    /** [streakMovieIds] is the longest run of liked movies, in the order they were watched. */
    data class Moods(val months: List<MonthMood>, val streakMovieIds: List<Uuid>)

    /** Release years of the movies this member picked. [milestoneIds] run from the oldest pick to the newest. Between them
     * comes the member's highest-ranked pick from the year found a quarter, half and three quarters of the way through.
     * A member with fewer than five picks has fewer. */
    data class Era(val averageYear: Int, val decades: List<LabelCount>, val milestoneIds: List<Uuid>)

    data class LabelCount(val label: String, val count: Int)

    data class Passport(val countries: List<LabelCount>, val newCountries: List<String>)

    /** [earlierMovieIds] are from earlier years. Both lists go best first. */
    data class Director(val name: String, val movieIds: List<Uuid>, val earlierMovieIds: List<Uuid>)

    /** [leaningMemberId] is the member whose picks this genre belongs to the most, given how many movies each member picked.
     * [lean] is 0 when they picked no more than their share of it, and 1 when they picked all of it. */
    data class GenreCount(val label: String, val count: Int, val leaningMemberId: Uuid, val lean: Double)

    /** [signatureGenre] is the genre this member picks far more than the rest of the club does, not just their most
     * common one, which is usually Drama for everybody. */
    data class Taste(
        val pickCount: Int,
        val genres: List<GenreCount>,
        val signatureGenre: GenreCount? = null,
        val lovedGenre: String? = null,
        val leastLovedGenre: String? = null,
    )

    data class OwnRating(val movieId: Uuid, val review: MovieReviewRow)

    /** [closeness] is 1 when both always rate alike and 0 when they are always at opposite ends. */
    data class Companion(
        val memberId: Uuid,
        val sharedCount: Int,
        val closeness: Double,
        val ownPicksRated: Int,
        val ownPicksLiked: Int,
        val theirPicksRated: Int,
        val theirPicksLiked: Int,
    )

    data class Split(val movieId: Uuid, val companionId: Uuid, val ownReview: MovieReviewRow, val companionReview: MovieReviewRow)

    data class WatchedMovie(val movieId: Uuid, val month: Int, val review: MovieReviewRow)

    /** An earlier year, for comparing. */
    data class YearSummary(
        val year: Int,
        val movieCount: Int,
        val runtimeMinutes: Int,
        val quality: List<OptionCount>,
        val sentiment: List<OptionCount>,
        val averagePickYear: Int? = null,
        val signatureGenre: String? = null,
        val countries: List<LabelCount>,
        val directorName: String? = null,
        val directorMovieCount: Int? = null,
        val widestSplit: Split? = null,
        val perfectMatchIds: List<Uuid>,
        val topMovieId: Uuid? = null,
        val bottomMovieId: Uuid? = null,
    )

    data class Personality(val type: PersonalityType, val high: Int, val middle: Int, val low: Int)
}
