package br.com.gabryel.movieclub.routing.meeting

import br.com.gabryel.movieclub.routing.movie.MovieResponse
import br.com.gabryel.movieclub.routing.movie.MovieReviewResponse
import br.com.gabryel.movieclub.routing.series.EpisodeResponse
import br.com.gabryel.movieclub.routing.series.EpisodeReviewResponse
import br.com.gabryel.movieclub.routing.series.SeriesResponse
import kotlinx.serialization.Serializable

@Serializable
data class CreateMeetingRequest(
    val date: String,
    val assignedMemberId: String? = null,
)

@Serializable
data class GenerateMeetingsRequest(
    val from: String,
    val to: String,
    val frequency: String,
    val dayOfWeek: String? = null,
    val dayOfMonth: Int? = null,
)

@Serializable
data class MeetingDraftRequest(
    val date: String,
    val assignedMemberId: String,
)

@Serializable
data class CreateMeetingsBatchRequest(
    val meetings: List<MeetingDraftRequest>,
)

@Serializable
data class PlannedMeetingResponse(
    val date: String,
    val assignedMemberId: String,
)

@Serializable
data class ExistingMeetingResponse(
    val date: String,
    val assignedMemberId: String?,
    val placement: String,
)

@Serializable
data class MeetingPlanResponse(
    val meetings: List<PlannedMeetingResponse>,
    val existing: List<ExistingMeetingResponse>,
)

@Serializable
data class PostponeMeetingRequest(
    val date: String,
)

@Serializable
data class MeetingResponse(
    val id: String,
    val clubId: String,
    val date: String,
    val assignedMemberId: String?,
)

@Serializable
data class MeetingMoviePickResponse(
    val movie: MovieResponse,
    val reviews: List<MovieReviewResponse>,
)

@Serializable
data class MeetingEpisodePickResponse(
    val episode: EpisodeResponse,
    val reviews: List<EpisodeReviewResponse>,
    val series: SeriesResponse?,
)

@Serializable
data class MeetingWithPicksResponse(
    val id: String,
    val clubId: String,
    val date: String,
    val assignedMemberId: String?,
    val movies: List<MeetingMoviePickResponse>,
    val episodes: List<MeetingEpisodePickResponse>,
)
