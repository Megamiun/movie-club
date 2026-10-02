package br.com.gabryel.movieclub.routing.publicview

import br.com.gabryel.movieclub.db.repositories.dto.Translation
import br.com.gabryel.movieclub.db.repositories.dto.WatchlistEntryRow
import br.com.gabryel.movieclub.routing.club.toResponse
import br.com.gabryel.movieclub.routing.meeting.MeetingEpisodePickResponse
import br.com.gabryel.movieclub.routing.meeting.MeetingMoviePickResponse
import br.com.gabryel.movieclub.routing.movie.TranslationResponse
import br.com.gabryel.movieclub.routing.movie.toResponse
import br.com.gabryel.movieclub.routing.series.toResponse
import br.com.gabryel.movieclub.routing.uuidPathParam
import br.com.gabryel.movieclub.routing.watchlist.WatchlistEntryResponse
import br.com.gabryel.movieclub.service.MeetingEpisodePick
import br.com.gabryel.movieclub.service.MeetingMoviePick
import br.com.gabryel.movieclub.service.MeetingWithPicks
import br.com.gabryel.movieclub.service.PublicClubBundle
import br.com.gabryel.movieclub.service.PublicClubService
import br.com.gabryel.movieclub.service.PublicMeetingsBundle
import br.com.gabryel.movieclub.service.PublicMember
import br.com.gabryel.movieclub.service.PublicWatchlistBundle
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get

/** Every route here is deliberately unauthenticated -- no `authenticate("auth-jwt") { }` wrapper, same posture as
 * `GET /media-items/image-proxy` -- and gated entirely by [PublicClubService]/[br.com.gabryel.movieclub.service.ClubService.requirePubliclyViewable]
 * instead of a membership check. Kept in its own file/package, physically separate from every other `*Routes`
 * (all of which live inside an `authenticate` block), so the auth boundary stays visible at a glance rather than
 * mixed into an existing authenticated route file. */
fun Route.publicRoutes(publicClubService: PublicClubService) {
    get("/public/clubs/{clubId}") {
        val bundle = publicClubService.getPublicClub(call.uuidPathParam("clubId"))
        call.respond(bundle.toResponse())
    }

    get("/public/clubs/{clubId}/meetings") {
        val bundle = publicClubService.listPublicMeetings(call.uuidPathParam("clubId"))
        call.respond(bundle.toResponse())
    }

    get("/public/clubs/{clubId}/watchlist") {
        val bundle = publicClubService.listPublicWatchlist(call.uuidPathParam("clubId"))
        call.respond(bundle.toResponse())
    }
}

private fun PublicClubBundle.toResponse() = PublicClubResponse(
    id = club.id.toString(),
    name = club.name,
    preferredLanguages = club.preferredLanguages,
    ignoredLanguages = club.ignoredLanguages,
    ratingScales = ratingScales.map { it.toResponse() },
)

private fun PublicMember.toResponse() = PublicMemberResponse(id.toString(), name, color)

private fun PublicMeetingsBundle.toResponse() = PublicMeetingsBundleResponse(
    members = members.map { it.toResponse() },
    meetings = meetings.map { it.toResponse() },
)

private fun MeetingWithPicks.toResponse() = PublicMeetingResponse(
    id = id.toString(),
    date = date.toString(),
    movies = movies.map { it.toResponse() },
    episodes = episodes.map { it.toResponse() },
)

private fun MeetingMoviePick.toResponse() = MeetingMoviePickResponse(
    movie = movie.toResponse(),
    reviews = reviews.map { it.toResponse() },
)

private fun MeetingEpisodePick.toResponse() = MeetingEpisodePickResponse(
    episode = episode.toResponse(),
    reviews = reviews.map { it.toResponse() },
    series = series?.toResponse(),
)

private fun PublicWatchlistBundle.toResponse() = PublicWatchlistBundleResponse(
    members = members.map { it.toResponse() },
    entries = entries.map { it.toResponse() },
)

private fun WatchlistEntryRow.toResponse() = WatchlistEntryResponse(
    id = id.toString(),
    clubId = clubId.toString(),
    memberId = memberId.toString(),
    mediaItemId = mediaItemId.toString(),
    type = type.name,
    title = title,
    imdbId = imdbId,
    year = year,
    posterUrl = posterUrl,
    imdbRating = imdbRating?.toPlainString(),
    originalLanguage = originalLanguage,
    translations = translations.map { it.toResponse() },
    position = position,
)

private fun Translation.toResponse() = TranslationResponse(languageCode, countryCode, englishName, title)
