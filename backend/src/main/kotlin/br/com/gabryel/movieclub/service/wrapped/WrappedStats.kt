package br.com.gabryel.movieclub.service.wrapped

import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import kotlin.uuid.Uuid

/** One member's year in the club. Every section is null or empty when the year has too little data for it. Movie ids
 * are pick ids ([MovieRow.id]) and always resolve within [movies]. */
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
    val quote: Quote? = null,
    val hitMovieId: Uuid? = null,
    val flopMovieId: Uuid? = null,
    val companions: List<Companion>,
    val splits: List<Split>,
    val perfectMatchIds: List<Uuid>,
    val personality: Personality? = null,
    val topMovieIds: List<Uuid>,
) {
    data class Totals(
        val movieCount: Int,
        val runtimeMinutes: Int,
        val previousMovieCount: Int? = null,
        val longestMovieId: Uuid? = null,
        val busiestMonth: Int? = null,
        val busiestMonthCount: Int? = null,
    )

    data class OptionCount(val optionId: Uuid, val count: Int)

    /** Every option of each scale, best first, including the ones this member never used. */
    data class RatingHabits(val quality: List<OptionCount>, val sentiment: List<OptionCount>)

    data class MonthMood(val month: Int, val movieCount: Int, val averageScore: Double)

    data class Moods(val months: List<MonthMood>, val likedStreak: Int, val streakStartId: Uuid? = null, val streakEndId: Uuid? = null)

    /** Release years of the movies this member picked. */
    data class Era(val averageYear: Int, val decades: List<LabelCount>, val oldestMovieId: Uuid, val newestMovieId: Uuid)

    data class Quote(val movieId: Uuid, val text: String, val commentCount: Int)

    data class LabelCount(val label: String, val count: Int)

    data class Passport(val countries: List<LabelCount>, val newCountries: List<String>)

    data class Director(val name: String, val movieIds: List<Uuid>)

    /** [signatureGenre] is the genre this member picks far more than the rest of the club does, not just their most
     * common one, which is usually Drama for everybody. */
    data class Taste(
        val pickCount: Int,
        val genres: List<LabelCount>,
        val signatureGenre: LabelCount? = null,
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

    data class Personality(val type: PersonalityType, val high: Int, val middle: Int, val low: Int)
}
