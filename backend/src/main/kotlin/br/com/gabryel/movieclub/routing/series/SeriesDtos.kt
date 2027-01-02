package br.com.gabryel.movieclub.routing.series

import br.com.gabryel.movieclub.routing.movie.TranslationResponse
import kotlinx.serialization.Serializable

@Serializable
data class AddSeriesRequest(
    val imdbUrlOrId: String? = null,
    val tmdbId: String? = null,
)

@Serializable
data class LoadEpisodesRequest(
    val tmdbId: String,
    val refresh: Boolean = false,
)

@Serializable
data class SeriesEpisodesResponse(
    val series: SeriesCatalogResponse,
    val seasons: List<SeasonEpisodesResponse>,
)

@Serializable
data class SeasonEpisodesResponse(
    val season: SeasonResponse,
    val episodes: List<EpisodeResponse>,
)

@Serializable
data class AddMeetingEpisodesRequest(
    val episodeIds: List<String>,
    val chosenByMemberId: String? = null,
)

@Serializable
data class SeriesSearchResultResponse(
    val tmdbId: String,
    val title: String,
    val originalTitle: String,
    val year: Int?,
    val posterUrl: String?,
    val creator: String?,
)

@Serializable
data class EpisodeSearchSeriesTitleResponse(
    val originalTitle: String,
    val originalLanguage: String?,
    val translations: List<TranslationResponse>,
    val customTitle: String?,
    val displayTitlePreference: String,
    val displayLanguageCode: String?,
)

@Serializable
data class EpisodeSearchResultResponse(
    val episodeId: String,
    val seasonId: String,
    val series: EpisodeSearchSeriesTitleResponse,
    val seasonNumber: Int,
    val episodeNumber: Int,
    val episodeTitle: String?,
)

@Serializable
data class UpdateSeriesRequest(
    val customTitle: String? = null,
    val preference: String,
    val languageCode: String? = null,
)

@Serializable
data class SeriesResponse(
    val id: String,
    val globalSeriesId: String,
    val clubId: String,
    val chosenById: String,
    val imdbId: String,
    val tmdbId: String?,
    val originalTitle: String,
    val originalLanguage: String?,
    val translations: List<TranslationResponse>,
    val customTitle: String?,
    val displayTitlePreference: String,
    val displayLanguageCode: String?,
    val year: Int?,
    val genre: List<String>?,
    val originCountry: List<String>?,
    val productionCountries: List<String>?,
    val imdbRating: String?,
    val creator: String?,
    val posterS3Key: String?,
    val posterUrl: String?,
    val mediaItemId: String?,
)

@Serializable
data class SeriesCatalogResponse(
    val id: String,
    val imdbId: String,
    val tmdbId: String?,
    val originalTitle: String,
    val originalLanguage: String?,
    val translations: List<TranslationResponse>,
    val year: Int?,
    val genre: List<String>?,
    val originCountry: List<String>?,
    val productionCountries: List<String>?,
    val imdbRating: String?,
    val creator: String?,
    val posterUrl: String?,
    val status: String?,
    val mediaItemId: String?,
)

@Serializable
data class ImportSeasonsResponse(
    val created: Int,
)

@Serializable
data class AddSeasonRequest(
    val number: Int,
    val title: String? = null,
)

@Serializable
data class SeasonResponse(
    val id: String,
    val seriesId: String,
    val number: Int,
    val title: String?,
)

@Serializable
data class AddEpisodeRequest(
    val number: Int,
    val title: String? = null,
    val meetingId: String? = null,
)

@Serializable
data class EpisodeResponse(
    val id: String,
    val seasonId: String,
    val number: Int,
    val title: String?,
    val airDate: String?,
    val overview: String?,
    val runtimeMinutes: Int?,
    val director: String?,
    val directorImdbId: String?,
    val imdbId: String?,
    val imdbRating: String?,
    val mediaItemId: String?,
)

@Serializable
data class RateRequest(
    val qualityOptionId: String? = null,
    val sentimentOptionId: String? = null,
    val comment: String? = null,
)

@Serializable
data class RateOptionRequest(
    val optionId: String?,
    // Null means "my own review" -- any member may rate another's pick, same posture as MovieDtos' equivalent.
    val memberId: String? = null,
)

@Serializable
data class SeriesReviewResponse(
    val seriesId: String,
    val memberId: String,
    val qualityOptionId: String?,
    val sentimentOptionId: String?,
    val comment: String?,
)

@Serializable
data class SeasonReviewResponse(
    val seasonId: String,
    val memberId: String,
    val qualityOptionId: String?,
    val sentimentOptionId: String?,
    val comment: String?,
)

@Serializable
data class EpisodeReviewResponse(
    val episodeId: String,
    val memberId: String,
    val qualityOptionId: String?,
    val sentimentOptionId: String?,
    val comment: String?,
)
