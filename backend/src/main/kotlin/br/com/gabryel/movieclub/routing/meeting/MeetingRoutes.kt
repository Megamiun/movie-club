package br.com.gabryel.movieclub.routing.meeting

import br.com.gabryel.movieclub.db.repositories.dto.MeetingRow
import br.com.gabryel.movieclub.routing.actingMemberId
import br.com.gabryel.movieclub.routing.movie.toResponse
import br.com.gabryel.movieclub.routing.series.toResponse
import br.com.gabryel.movieclub.routing.toIntOrBadRequest
import br.com.gabryel.movieclub.routing.toUuidOrBadRequest
import br.com.gabryel.movieclub.routing.uuidPathParam
import br.com.gabryel.movieclub.routing.viewerMemberId
import br.com.gabryel.movieclub.service.MeetingEpisodePick
import br.com.gabryel.movieclub.service.MeetingMoviePick
import br.com.gabryel.movieclub.service.MeetingService
import br.com.gabryel.movieclub.service.MeetingWithPicks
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
import kotlinx.datetime.LocalDate

fun Route.meetingRoutes(meetingService: MeetingService) {
    authenticate("auth-jwt", optional = true) {
        get("/clubs/{clubId}/meetings") {
            val year = call.request.queryParameters["year"]?.toIntOrBadRequest()
            val meetings = meetingService.listMeetings(call.uuidPathParam("clubId"), call.viewerMemberId(), year)
            call.respond(meetings.map { it.toResponse() })
        }

        get("/clubs/{clubId}/meetings/years") {
            val years = meetingService.listYears(call.uuidPathParam("clubId"), call.viewerMemberId())
            call.respond(years)
        }

        get("/meetings/{meetingId}") {
            val meeting = meetingService.getMeeting(call.uuidPathParam("meetingId"), call.viewerMemberId())
            call.respond(meeting.toResponse())
        }
    }

    authenticate("auth-jwt") {
        post("/clubs/{clubId}/meetings") {
            val body = call.receive<CreateMeetingRequest>()
            val meeting = meetingService.createMeeting(
                call.uuidPathParam("clubId"),
                call.actingMemberId(),
                LocalDate.parse(body.date),
                body.assignedMemberId?.toUuidOrBadRequest(),
            )
            call.respond(Created, meeting.toResponse())
        }

        patch("/meetings/{meetingId}") {
            val body = call.receive<PostponeMeetingRequest>()
            val meeting = meetingService.postponeMeeting(
                call.uuidPathParam("meetingId"),
                call.actingMemberId(),
                LocalDate.parse(body.date),
            )
            call.respond(meeting.toResponse())
        }

        post("/meetings/{meetingId}/swap/{otherId}") {
            val (a, b) = meetingService.swapAssignments(
                call.uuidPathParam("meetingId"),
                call.uuidPathParam("otherId"),
                call.actingMemberId(),
            )
            call.respond(listOf(a.toResponse(), b.toResponse()))
        }

        post("/meetings/{meetingId}/merge/{fromId}") {
            val meeting = meetingService.mergeMeetings(
                call.uuidPathParam("meetingId"),
                call.uuidPathParam("fromId"),
                call.actingMemberId(),
            )
            call.respond(meeting.toResponse())
        }

        delete("/meetings/{meetingId}") {
            meetingService.deleteMeeting(call.uuidPathParam("meetingId"), call.actingMemberId())
            call.respond(NoContent)
        }
    }
}

private fun MeetingRow.toResponse() = MeetingResponse(
    id = id.toString(),
    clubId = clubId.toString(),
    date = date.toString(),
    assignedMemberId = assignedMemberId?.toString(),
)

private fun MeetingWithPicks.toResponse() = MeetingWithPicksResponse(
    id = id.toString(),
    clubId = clubId.toString(),
    date = date.toString(),
    assignedMemberId = assignedMemberId?.toString(),
    movies = movies.map { it.toResponse() },
    episodes = episodes.map { it.toResponse() },
)

private fun MeetingMoviePick.toResponse() = MeetingMoviePickResponse(
    movie = movie.toResponse(includeTranslations = false),
    reviews = reviews.map { it.toResponse() },
)

private fun MeetingEpisodePick.toResponse() = MeetingEpisodePickResponse(
    episode = episode.toResponse(),
    reviews = reviews.map { it.toResponse() },
    series = series?.toResponse(includeTranslations = false),
)
