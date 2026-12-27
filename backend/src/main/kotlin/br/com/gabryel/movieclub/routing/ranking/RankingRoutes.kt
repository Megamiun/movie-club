package br.com.gabryel.movieclub.routing.ranking

import br.com.gabryel.movieclub.routing.actingMemberId
import br.com.gabryel.movieclub.routing.movie.TranslationResponse
import br.com.gabryel.movieclub.routing.uuidPathParam
import br.com.gabryel.movieclub.routing.viewerMemberId
import br.com.gabryel.movieclub.service.RankedMovie
import br.com.gabryel.movieclub.service.RankingService
import io.ktor.http.HttpStatusCode.Companion.NoContent
import io.ktor.server.auth.authenticate
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import io.ktor.server.routing.patch

fun Route.rankingRoutes(rankingService: RankingService) {
    authenticate("auth-jwt", optional = true) {
        get("/clubs/{clubId}/members/{memberId}/ranking/movies") {
            val ranked = rankingService.listMovies(
                call.uuidPathParam("clubId"),
                call.uuidPathParam("memberId"),
                call.viewerMemberId(),
            )
            call.respond(ranked.map { it.toResponse() })
        }
    }

    authenticate("auth-jwt") {
        patch("/clubs/{clubId}/ranking/movies/{movieId}") {
            val body = call.receive<UpdateMovieRankRequest>()
            rankingService.moveMovie(
                call.uuidPathParam("clubId"),
                call.actingMemberId(),
                call.uuidPathParam("movieId"),
                body.position,
            )
            call.respond(NoContent)
        }
    }
}

private fun RankedMovie.toResponse() = RankedMovieResponse(
    movieId = movie.globalMovieId.toString(),
    position = position,
    originalTitle = movie.originalTitle,
    originalLanguage = movie.originalLanguage,
    year = movie.year,
    director = movie.director,
    imdbId = movie.imdbId,
    posterUrl = movie.posterUrl,
    translations = movie.translations.map { TranslationResponse(it.languageCode, it.countryCode, it.englishName, it.title) },
    qualityOptionId = review.qualityOptionId?.toString(),
    sentimentOptionId = review.sentimentOptionId?.toString(),
)
