package br.com.gabryel.movieclub.routing.movie

import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.Translation
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.routing.actingMemberId
import br.com.gabryel.movieclub.routing.toDisplayTitlePreferenceOrBadRequest
import br.com.gabryel.movieclub.routing.toIntOrBadRequest
import br.com.gabryel.movieclub.routing.toUuidOrBadRequest
import br.com.gabryel.movieclub.routing.uuidPathParam
import br.com.gabryel.movieclub.routing.viewerMemberId
import br.com.gabryel.movieclub.service.MovieService
import br.com.gabryel.movieclub.service.WatchlistService
import br.com.gabryel.movieclub.service.tmdb.TmdbMovieSearchItem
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
import io.ktor.server.routing.put

fun Route.movieRoutes(movieService: MovieService, watchlistService: WatchlistService) {
    authenticate("auth-jwt", optional = true) {
        get("/meetings/{meetingId}/movies") {
            val movies = movieService.listMovies(call.uuidPathParam("meetingId"), call.viewerMemberId())
            call.respond(movies.map { it.toResponse() })
        }

        get("/movies/{movieId}/reviews") {
            val reviews = movieService.listReviews(call.uuidPathParam("movieId"), call.viewerMemberId())
            call.respond(reviews.map { it.toResponse() })
        }

        get("/movies/{movieId}/translations") {
            val movie = movieService.getMovieForViewer(call.uuidPathParam("movieId"), call.viewerMemberId())
            call.respond(movie.translations.map { it.toResponse() })
        }
    }

    authenticate("auth-jwt") {
        get("/movies/search") {
            val query = call.request.queryParameters["q"].orEmpty()
            val results = movieService.searchMovies(query)
            call.respond(results.map { it.toResponse() })
        }

        post("/meetings/{meetingId}/movies") {
            val body = call.receive<AddMovieRequest>()
            val actingMemberId = call.actingMemberId()
            val meetingId = call.uuidPathParam("meetingId")
            val movie = when {
                body.fromWatchlistEntryId != null ->
                    watchlistService.moveEntryToMeeting(body.fromWatchlistEntryId.toUuidOrBadRequest(), meetingId, actingMemberId)
                body.tmdbId != null ->
                    movieService.addMovieByTmdbId(
                        meetingId,
                        actingMemberId,
                        body.tmdbId.toIntOrBadRequest(),
                        body.watchLink,
                        body.chosenByMemberId?.toUuidOrBadRequest() ?: actingMemberId,
                    )
                body.imdbUrlOrId != null ->
                    movieService.addMovie(meetingId, actingMemberId, body.imdbUrlOrId, body.watchLink)
                else -> throw BadRequestException("One of imdbUrlOrId, tmdbId, or fromWatchlistEntryId is required")
            }
            call.respond(Created, movie.toResponse())
        }

        patch("/movies/{movieId}") {
            val movieId = call.uuidPathParam("movieId")
            val actingMemberId = call.actingMemberId()
            val body = call.receive<UpdateMovieRequest>()
            if (body.preference != null) {
                movieService.updateDisplayTitle(
                    movieId,
                    actingMemberId,
                    body.customTitle,
                    body.preference.toDisplayTitlePreferenceOrBadRequest(),
                    body.languageCode,
                )
            }
            if (body.watchLink != null) {
                movieService.updateWatchLink(movieId, actingMemberId, body.watchLink)
            }
            if (body.meetingId != null) {
                movieService.moveToMeeting(movieId, actingMemberId, body.meetingId.toUuidOrBadRequest())
            }
            call.respond(movieService.getMovie(movieId, actingMemberId).toResponse())
        }

        delete("/movies/{movieId}") {
            movieService.deleteMovie(call.uuidPathParam("movieId"), call.actingMemberId())
            call.respond(NoContent)
        }

        put("/movies/{movieId}/review") {
            val body = call.receive<RateMovieRequest>()
            val review = movieService.rate(
                call.uuidPathParam("movieId"),
                call.actingMemberId(),
                body.qualityOptionId?.toUuidOrBadRequest(),
                body.sentimentOptionId?.toUuidOrBadRequest(),
                body.comment,
            )
            call.respond(review.toResponse())
        }

        patch("/movies/{movieId}/review/quality") {
            val body = call.receive<RateMovieOptionRequest>()
            val actingMemberId = call.actingMemberId()
            val review = movieService.rateQuality(
                call.uuidPathParam("movieId"),
                actingMemberId,
                body.optionId?.toUuidOrBadRequest(),
                body.memberId?.toUuidOrBadRequest() ?: actingMemberId,
            )
            call.respond(review.toResponse())
        }

        patch("/movies/{movieId}/review/sentiment") {
            val body = call.receive<RateMovieOptionRequest>()
            val actingMemberId = call.actingMemberId()
            val review = movieService.rateSentiment(
                call.uuidPathParam("movieId"),
                actingMemberId,
                body.optionId?.toUuidOrBadRequest(),
                body.memberId?.toUuidOrBadRequest() ?: actingMemberId,
            )
            call.respond(review.toResponse())
        }
    }
}

// includeTranslations = false omits the translations array for the meetings response, which polls every 5s
// and rarely reads it -- see GET /movies/{movieId}/translations above for the on-demand fetch.
fun MovieRow.toResponse(includeTranslations: Boolean = true) = MovieResponse(
    id = id.toString(),
    meetingId = meetingId.toString(),
    chosenById = chosenById.toString(),
    imdbId = imdbId,
    tmdbId = tmdbId,
    originalTitle = originalTitle,
    originalLanguage = originalLanguage,
    translations = if (includeTranslations) translations.map { it.toResponse() } else emptyList(),
    customTitle = customTitle,
    displayTitlePreference = displayTitlePreference.name,
    displayLanguageCode = displayLanguageCode,
    year = year,
    director = director,
    directorImdbId = directorImdbId,
    runtimeMinutes = runtimeMinutes,
    genre = genre,
    originCountry = originCountry,
    productionCountries = productionCountries,
    imdbRating = imdbRating?.toPlainString(),
    posterS3Key = posterS3Key,
    posterUrl = posterUrl,
    watchLink = watchLink,
    mediaItemId = mediaItemId?.toString(),
)

private fun Translation.toResponse() = TranslationResponse(languageCode, countryCode, englishName, title)

private fun TmdbMovieSearchItem.toResponse() = MovieSearchResultResponse(
    tmdbId = id.toString(),
    title = title,
    originalTitle = originalTitle,
    year = year,
    posterUrl = posterPath?.let { "https://image.tmdb.org/t/p/w92$it" },
    director = director,
)

fun MovieReviewRow.toResponse() = MovieReviewResponse(
    movieId = movieId.toString(),
    memberId = memberId.toString(),
    qualityOptionId = qualityOptionId?.toString(),
    sentimentOptionId = sentimentOptionId?.toString(),
    comment = comment,
)
