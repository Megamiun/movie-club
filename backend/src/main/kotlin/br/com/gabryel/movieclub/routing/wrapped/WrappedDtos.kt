package br.com.gabryel.movieclub.routing.wrapped

import br.com.gabryel.movieclub.routing.movie.TranslationResponse
import kotlinx.serialization.Serializable

@Serializable
data class WrappedMovieResponse(
    val id: String,
    val meetingId: String,
    val chosenById: String,
    val originalTitle: String,
    val originalLanguage: String?,
    val translations: List<TranslationResponse>,
    val customTitle: String?,
    val displayTitlePreference: String,
    val displayLanguageCode: String?,
    val year: Int?,
    val director: String?,
    val runtimeMinutes: Int?,
    val imdbRating: Double?,
    val posterUrl: String?,
)

@Serializable
data class WrappedRatingResponse(val qualityOptionId: String?, val sentimentOptionId: String?)

@Serializable
data class LabelCountResponse(val label: String, val count: Int)

@Serializable
data class WrappedTotalsResponse(
    val movieCount: Int,
    val runtimeMinutes: Int,
    val previousMovieCount: Int?,
    val longestMovieId: String?,
    val shortestMovieId: String?,
    val busiestMonth: Int?,
    val busiestMonthCount: Int?,
)

@Serializable
data class OptionCountResponse(val optionId: String, val count: Int)

@Serializable
data class WrappedRatingHabitsResponse(val quality: List<OptionCountResponse>, val sentiment: List<OptionCountResponse>)

@Serializable
data class MonthMoodResponse(val month: Int, val movieCount: Int, val averageScore: Double)

@Serializable
data class WrappedMoodsResponse(
    val months: List<MonthMoodResponse>,
    val streakMovieIds: List<String>,
)

@Serializable
data class WrappedEraResponse(
    val averageYear: Int,
    val decades: List<LabelCountResponse>,
    val milestoneIds: List<String>,
)

@Serializable
data class WrappedPassportResponse(val countries: List<LabelCountResponse>, val newCountries: List<String>)

@Serializable
data class WrappedDirectorResponse(val name: String, val movieIds: List<String>, val earlierMovieIds: List<String>)

@Serializable
data class WrappedGenreResponse(val label: String, val count: Int, val leaningMemberId: String, val lean: Double)

@Serializable
data class WrappedTasteResponse(
    val pickCount: Int,
    val genres: List<WrappedGenreResponse>,
    val signatureGenre: WrappedGenreResponse?,
    val lovedGenre: String?,
    val leastLovedGenre: String?,
)

@Serializable
data class WrappedOwnRatingResponse(val movieId: String, val rating: WrappedRatingResponse)

@Serializable
data class WrappedCompanionResponse(
    val memberId: String,
    val sharedCount: Int,
    val closeness: Double,
    val ownPicksRated: Int,
    val ownPicksLiked: Int,
    val theirPicksRated: Int,
    val theirPicksLiked: Int,
)

@Serializable
data class WrappedSplitResponse(
    val movieId: String,
    val companionId: String,
    val ownRating: WrappedRatingResponse,
    val companionRating: WrappedRatingResponse,
)

@Serializable
data class WrappedPersonalityResponse(val type: String, val high: Int, val middle: Int, val low: Int)

@Serializable
data class WatchedMovieResponse(val movieId: String, val month: Int, val rating: WrappedRatingResponse)

@Serializable
data class WrappedYearSummaryResponse(
    val year: Int,
    val movieCount: Int,
    val runtimeMinutes: Int,
    val quality: List<OptionCountResponse>,
    val sentiment: List<OptionCountResponse>,
    val averagePickYear: Int?,
    val signatureGenre: String?,
    val countries: List<LabelCountResponse>,
    val directorName: String?,
    val directorMovieCount: Int?,
    val widestSplit: WrappedSplitResponse?,
    val perfectMatchIds: List<String>,
    val topMovieId: String?,
    val bottomMovieId: String?,
)

@Serializable
data class WrappedResponse(
    val movies: List<WrappedMovieResponse>,
    val posterUrls: List<String>,
    val unratedMovieIds: List<String>,
    val totals: WrappedTotalsResponse,
    val ratingHabits: WrappedRatingHabitsResponse,
    val moods: WrappedMoodsResponse?,
    val era: WrappedEraResponse?,
    val passport: WrappedPassportResponse?,
    val director: WrappedDirectorResponse?,
    val taste: WrappedTasteResponse?,
    val headVsHeart: WrappedOwnRatingResponse?,
    val championed: WrappedOwnRatingResponse?,
    val dismissed: WrappedOwnRatingResponse?,
    val hitMovieId: String?,
    val flopMovieId: String?,
    val companions: List<WrappedCompanionResponse>,
    val splits: List<WrappedSplitResponse>,
    val perfectMatchIds: List<String>,
    val personality: WrappedPersonalityResponse?,
    val placedMovieIds: List<String>,
    val top: List<WrappedOwnRatingResponse>,
    val bottom: List<WrappedOwnRatingResponse>,
    val watched: List<WatchedMovieResponse>,
    val history: List<WrappedYearSummaryResponse>,
)
