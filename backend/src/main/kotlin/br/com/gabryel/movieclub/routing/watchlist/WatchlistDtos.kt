package br.com.gabryel.movieclub.routing.watchlist

import br.com.gabryel.movieclub.routing.movie.TranslationResponse
import kotlinx.serialization.Serializable

@Serializable
data class AddWatchlistEntryRequest(
    val type: String,
    val tmdbId: String,
    // Null means "add to my own list" -- any club member may target any other member's list (see WatchlistService).
    val memberId: String? = null,
)

@Serializable
data class UpdateWatchlistEntryRequest(
    val position: Int,
)

@Serializable
data class ScheduleSeriesRequest(
    val meetings: List<MeetingEpisodesRequest>,
    val chosenByMemberId: String? = null,
)

@Serializable
data class MeetingEpisodesRequest(
    val meetingId: String,
    val episodeIds: List<String>,
)

@Serializable
data class ScheduleSeriesResponse(
    val removedFromWatchlist: Boolean,
)

@Serializable
data class WatchlistEntryResponse(
    val id: String,
    val clubId: String,
    val memberId: String,
    val mediaItemId: String,
    val type: String,
    val title: String,
    val imdbId: String,
    val tmdbId: String?,
    val year: Int?,
    val posterUrl: String?,
    val imdbRating: String?,
    val originalLanguage: String?,
    val translations: List<TranslationResponse>,
    val originCountry: List<String>?,
    val position: Int,
)
