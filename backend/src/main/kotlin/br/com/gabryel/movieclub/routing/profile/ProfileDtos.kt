package br.com.gabryel.movieclub.routing.profile

import kotlinx.serialization.Serializable

@Serializable
data class ProfileResponse(
    val memberId: String,
    val name: String,
    val photoUrl: String?,
    val isOwnProfile: Boolean,
    val clubs: List<ProfileClubResponse>,
    val selectedClubId: String,
    val favoriteMovies: List<FavoriteMovieResponse>,
)

@Serializable
data class ProfileClubResponse(val id: String, val name: String)

@Serializable
data class FavoriteMovieResponse(
    val movieId: String,
    val position: Int?,
    val originalTitle: String,
    val originalLanguage: String?,
    val year: Int?,
    val posterUrl: String?,
    val imdbId: String,
)
