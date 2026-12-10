package br.com.gabryel.movieclub.routing

import br.com.gabryel.movieclub.db.DisplayTitlePreference
import br.com.gabryel.movieclub.db.MediaItemType
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.exception.UnauthorizedException
import io.ktor.server.application.ApplicationCall
import io.ktor.server.auth.jwt.JWTPrincipal
import io.ktor.server.auth.principal
import kotlinx.datetime.LocalDate
import kotlin.uuid.Uuid

fun ApplicationCall.uuidPathParam(name: String): Uuid =
    parameters[name]?.let { Uuid.parseOrNull(it) }
        ?: throw BadRequestException("Invalid or missing path parameter: $name")

fun ApplicationCall.actingMemberId(): Uuid {
    val principal = principal<JWTPrincipal>() ?: throw UnauthorizedException("Missing or invalid authentication")
    return Uuid.parse(principal.payload.getClaim("memberId").asString())
}

/** Ratings are only ever read from a club context, so the read routes that return them require this. */
fun ApplicationCall.requiredClubIdQuery(): Uuid =
    request.queryParameters["clubId"]?.toUuidOrBadRequest() ?: throw BadRequestException("clubId query parameter is required")

fun ApplicationCall.viewerMemberId(): Uuid? =
    principal<JWTPrincipal>()?.payload?.getClaim("memberId")?.asString()?.let { Uuid.parse(it) }

fun String.toUuidOrBadRequest(): Uuid =
    Uuid.parseOrNull(this) ?: throw BadRequestException("Invalid id: $this")

fun String.toIntOrBadRequest(): Int =
    toIntOrNull() ?: throw BadRequestException("Invalid number: $this")

fun String.toDisplayTitlePreferenceOrBadRequest(): DisplayTitlePreference =
    DisplayTitlePreference.entries.find { it.name == this }
        ?: throw BadRequestException("Invalid display title preference: $this")

fun String.toMediaItemTypeOrBadRequest(): MediaItemType =
    MediaItemType.entries.find { it.name == this }
        ?: throw BadRequestException("Invalid media item type: $this")

fun String.toLocalDateOrBadRequest(): LocalDate =
    runCatching { LocalDate.parse(this) }.getOrNull() ?: throw BadRequestException("Invalid date: $this")
