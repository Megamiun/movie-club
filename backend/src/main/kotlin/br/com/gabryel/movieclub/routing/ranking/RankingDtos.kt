package br.com.gabryel.movieclub.routing.ranking

import br.com.gabryel.movieclub.routing.movie.TranslationResponse
import kotlinx.serialization.Serializable

@Serializable
data class RankedMovieResponse(
    val movieId: String,
    val position: Int?,
    val originalTitle: String,
    val originalLanguage: String?,
    val year: Int?,
    val director: String?,
    val imdbId: String,
    val posterUrl: String?,
    val translations: List<TranslationResponse>,
    val qualityOptionId: String?,
    val sentimentOptionId: String?,
)

@Serializable
data class UpdateMovieRankRequest(val position: Int)
