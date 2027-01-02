package br.com.gabryel.movieclub.routing.watchlist

import br.com.gabryel.movieclub.db.repositories.dto.Translation
import br.com.gabryel.movieclub.db.repositories.dto.WatchlistEntryRow
import br.com.gabryel.movieclub.routing.actingMemberId
import br.com.gabryel.movieclub.routing.movie.TranslationResponse
import br.com.gabryel.movieclub.routing.movie.toResponse
import br.com.gabryel.movieclub.routing.toMediaItemTypeOrBadRequest
import br.com.gabryel.movieclub.routing.toUuidOrBadRequest
import br.com.gabryel.movieclub.routing.uuidPathParam
import br.com.gabryel.movieclub.routing.viewerMemberId
import br.com.gabryel.movieclub.service.WatchlistService
import io.ktor.http.HttpStatusCode.Companion.Created
import io.ktor.http.HttpStatusCode.Companion.NoContent
import io.ktor.server.auth.authenticate
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.patch
import io.ktor.server.routing.post

fun Route.watchlistRoutes(watchlistService: WatchlistService) {
    authenticate("auth-jwt", optional = true) {
        get("/clubs/{clubId}/watchlist") {
            val entries = watchlistService.listEntries(call.uuidPathParam("clubId"), call.viewerMemberId())
            call.respond(entries.map { it.toResponse() })
        }
    }

    authenticate("auth-jwt") {
        post("/clubs/{clubId}/watchlist") {
            val body = call.receive<AddWatchlistEntryRequest>()
            val actingMemberId = call.actingMemberId()
            val entry = watchlistService.addEntry(
                call.uuidPathParam("clubId"),
                actingMemberId,
                body.type.toMediaItemTypeOrBadRequest(),
                body.tmdbId,
                targetMemberId = body.memberId?.toUuidOrBadRequest() ?: actingMemberId,
            )
            call.respond(Created, entry.toResponse())
        }

        patch("/watchlist/{entryId}") {
            val body = call.receive<UpdateWatchlistEntryRequest>()
            val entry = watchlistService.moveEntry(
                call.uuidPathParam("entryId"),
                call.actingMemberId(),
                body.position,
            )
            call.respond(entry.toResponse())
        }

        post("/watchlist/{entryId}/schedule") {
            val body = call.receive<ScheduleSeriesRequest>()
            val removed = watchlistService.scheduleSeries(
                call.uuidPathParam("entryId"),
                call.actingMemberId(),
                body.meetings
                    .groupBy({ it.meetingId.toUuidOrBadRequest() }, { it.episodeIds.map { id -> id.toUuidOrBadRequest() } })
                    .mapValues { (_, episodeIds) -> episodeIds.flatten() },
                body.chosenByMemberId?.toUuidOrBadRequest(),
            )
            call.respond(ScheduleSeriesResponse(removed))
        }

        delete("/watchlist/{entryId}") {
            watchlistService.deleteEntry(call.uuidPathParam("entryId"), call.actingMemberId())
            call.respond(NoContent)
        }
    }
}

private fun WatchlistEntryRow.toResponse() = WatchlistEntryResponse(
    id = id.toString(),
    clubId = clubId.toString(),
    memberId = memberId.toString(),
    mediaItemId = mediaItemId.toString(),
    type = type.name,
    title = title,
    imdbId = imdbId,
    tmdbId = tmdbId,
    year = year,
    posterUrl = posterUrl,
    imdbRating = imdbRating?.toPlainString(),
    originalLanguage = originalLanguage,
    translations = translations.map { it.toResponse() },
    originCountry = originCountry,
    position = position,
)

private fun Translation.toResponse() = TranslationResponse(languageCode, countryCode, englishName, title)
