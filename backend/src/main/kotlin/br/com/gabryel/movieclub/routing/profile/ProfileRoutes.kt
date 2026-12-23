package br.com.gabryel.movieclub.routing.profile

import br.com.gabryel.movieclub.db.repositories.dto.RegisteredMember
import br.com.gabryel.movieclub.routing.actingMemberId
import br.com.gabryel.movieclub.routing.toUuidOrBadRequest
import br.com.gabryel.movieclub.routing.uuidPathParam
import br.com.gabryel.movieclub.service.MemberService
import br.com.gabryel.movieclub.service.ProfileService
import br.com.gabryel.movieclub.service.ProfileView
import io.ktor.server.auth.authenticate
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get

fun Route.profileRoutes(profileService: ProfileService, memberService: MemberService) {
    authenticate("auth-jwt") {
        get("/members/{memberId}/profile") {
            val viewerId = call.actingMemberId()
            val clubId = call.request.queryParameters["clubId"]?.toUuidOrBadRequest()
            val profile = profileService.getProfile(call.uuidPathParam("memberId"), viewerId, clubId)
            call.respond(profile.toResponse(viewerId, memberService))
        }
    }
}

private fun ProfileView.toResponse(viewerId: kotlin.uuid.Uuid, memberService: MemberService) = ProfileResponse(
    memberId = member.id.toString(),
    name = member.displayName,
    photoUrl = (member as? RegisteredMember)?.photoS3Key?.let(memberService::photoUrl),
    isOwnProfile = member.id == viewerId,
    clubs = sharedClubs.map { ProfileClubResponse(it.id.toString(), it.name) },
    selectedClubId = selectedClub.id.toString(),
    favoriteMovies = favorites.map {
        FavoriteMovieResponse(
            movieId = it.movie.globalMovieId.toString(),
            position = it.position,
            originalTitle = it.movie.originalTitle,
            originalLanguage = it.movie.originalLanguage,
            year = it.movie.year,
            posterUrl = it.movie.posterUrl,
            imdbId = it.movie.imdbId,
        )
    },
)
