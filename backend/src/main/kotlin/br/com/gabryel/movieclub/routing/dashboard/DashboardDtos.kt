package br.com.gabryel.movieclub.routing.dashboard

import kotlinx.serialization.Serializable

@Serializable
internal data class MovieHighlightResponse(
    val movieId: String,
    val originalTitle: String,
    val originalLanguage: String?,
    val customTitle: String?,
    val displayTitlePreference: String,
    val displayLanguageCode: String?,
    val detail: String? = null,
)

@Serializable
internal data class BucketResponse(
    val label: String,
    val count: Int,
    val movies: List<MovieHighlightResponse>,
)

@Serializable
internal data class MemberProfileResponse(
    val memberId: String,
    val displayName: String,
    val color: String?,
    val topQualityMovies: List<MovieHighlightResponse>,
    val bottomQualityMovies: List<MovieHighlightResponse>,
    val mostPickedGenres: List<String>,
    val bestLikedGenres: List<String>,
)

@Serializable
internal data class UnanimousPickResponse(
    val movie: MovieHighlightResponse,
    val raterCount: Int,
)

@Serializable
internal data class DashboardResponse(
    val movieCount: Int,
    val totalRuntimeMinutes: Int,
    val averageRuntimeMinutes: Double?,
    val longestMovies: List<MovieHighlightResponse>,
    val shortestMovies: List<MovieHighlightResponse>,
    val genreCounts: List<BucketResponse>,
    val countryCounts: List<BucketResponse>,
    val releaseYearBuckets: List<BucketResponse>,
    val qualityDistribution: List<BucketResponse>,
    val sentimentDistribution: List<BucketResponse>,
    val imdbBuckets: List<BucketResponse>,
    val averageImdbRating: Double?,
    val highestImdbMovies: List<MovieHighlightResponse>,
    val lowestImdbMovies: List<MovieHighlightResponse>,
    val memberProfiles: List<MemberProfileResponse>,
    val unanimousTopPicks: List<UnanimousPickResponse>,
)
