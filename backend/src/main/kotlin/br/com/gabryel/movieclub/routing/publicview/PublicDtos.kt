package br.com.gabryel.movieclub.routing.publicview

import br.com.gabryel.movieclub.routing.club.RatingScaleResponse
import br.com.gabryel.movieclub.routing.meeting.MeetingEpisodePickResponse
import br.com.gabryel.movieclub.routing.meeting.MeetingMoviePickResponse
import br.com.gabryel.movieclub.routing.watchlist.WatchlistEntryResponse
import kotlinx.serialization.Serializable

/** Deliberately just `{id, name, color}` -- never [br.com.gabryel.movieclub.routing.member.MemberSummaryResponse]/
 * `MemberResponse` (both carry email) or [br.com.gabryel.movieclub.routing.club.ClubMemberResponse] (carries the
 * two visibility flags themselves, not needed by a public viewer). */
@Serializable
internal data class PublicMemberResponse(
    val id: String,
    val name: String,
    val color: String?,
)

@Serializable
internal data class PublicClubResponse(
    val id: String,
    val name: String,
    val preferredLanguages: List<String>,
    val ignoredLanguages: List<String>,
    val ratingScales: List<RatingScaleResponse>,
)

/** Same shape as [br.com.gabryel.movieclub.routing.meeting.MeetingWithPicksResponse] minus `clubId`/
 * `assignedMemberId` -- a public viewer has no use for the internal club id, and `assignedMemberId` is dropped
 * entirely by design (see [br.com.gabryel.movieclub.service.PublicClubService]'s doc comment). */
@Serializable
internal data class PublicMeetingResponse(
    val id: String,
    val date: String,
    val movies: List<MeetingMoviePickResponse>,
    val episodes: List<MeetingEpisodePickResponse>,
)

@Serializable
internal data class PublicMeetingsBundleResponse(
    val members: List<PublicMemberResponse>,
    val meetings: List<PublicMeetingResponse>,
)

@Serializable
internal data class PublicWatchlistBundleResponse(
    val members: List<PublicMemberResponse>,
    val entries: List<WatchlistEntryResponse>,
)
