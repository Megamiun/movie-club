package br.com.gabryel.movieclub.routing.wrapped

import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.routing.actingMemberId
import br.com.gabryel.movieclub.routing.movie.TranslationResponse
import br.com.gabryel.movieclub.routing.toIntOrBadRequest
import br.com.gabryel.movieclub.routing.toUuidOrBadRequest
import br.com.gabryel.movieclub.routing.uuidPathParam
import br.com.gabryel.movieclub.service.wrapped.WrappedService
import br.com.gabryel.movieclub.service.wrapped.WrappedStats
import io.ktor.server.auth.authenticate
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get

fun Route.wrappedRoutes(wrappedService: WrappedService) {
    authenticate("auth-jwt") {
        get("/clubs/{clubId}/wrapped") {
            call.respond(wrappedService.listYears(call.uuidPathParam("clubId"), call.actingMemberId()))
        }

        get("/clubs/{clubId}/wrapped/{year}") {
            val year = call.parameters["year"]?.toIntOrBadRequest() ?: throw BadRequestException("Missing year")
            val viewerId = call.actingMemberId()
            val memberId = call.request.queryParameters["memberId"]?.toUuidOrBadRequest() ?: viewerId
            call.respond(wrappedService.getWrapped(call.uuidPathParam("clubId"), viewerId, year, memberId).toResponse())
        }
    }
}

private fun WrappedStats.toResponse() = WrappedResponse(
    movies = movies.map { it.toResponse() },
    posterUrls = posterUrls,
    unratedMovieIds = unratedMovieIds.map { it.toString() },
    totals = WrappedTotalsResponse(
        movieCount = totals.movieCount,
        runtimeMinutes = totals.runtimeMinutes,
        previousMovieCount = totals.previousMovieCount,
        longestMovieId = totals.longestMovieId?.toString(),
        shortestMovieId = totals.shortestMovieId?.toString(),
        busiestMonth = totals.busiestMonth,
        busiestMonthCount = totals.busiestMonthCount,
    ),
    ratingHabits = WrappedRatingHabitsResponse(
        quality = ratingHabits.quality.map { it.toResponse() },
        sentiment = ratingHabits.sentiment.map { it.toResponse() },
    ),
    moods = moods?.let {
        WrappedMoodsResponse(
            months = it.months.map { mood -> MonthMoodResponse(mood.month, mood.movieCount, mood.averageScore) },
            streakMovieIds = it.streakMovieIds.map { id -> id.toString() },
        )
    },
    era = era?.let {
        WrappedEraResponse(
            averageYear = it.averageYear,
            decades = it.decades.map { decade -> decade.toResponse() },
            milestoneIds = it.milestoneIds.map { id -> id.toString() },
        )
    },
    passport = passport?.let { WrappedPassportResponse(it.countries.map { country -> country.toResponse() }, it.newCountries) },
    director = director?.let { WrappedDirectorResponse(it.name, it.movieIds.map { id -> id.toString() }) },
    taste = taste?.let {
        WrappedTasteResponse(
            pickCount = it.pickCount,
            genres = it.genres.map { genre -> genre.toResponse() },
            signatureGenre = it.signatureGenre?.toResponse(),
            lovedGenre = it.lovedGenre,
            leastLovedGenre = it.leastLovedGenre,
        )
    },
    headVsHeart = headVsHeart?.toResponse(),
    championed = championed?.toResponse(),
    dismissed = dismissed?.toResponse(),
    hitMovieId = hitMovieId?.toString(),
    flopMovieId = flopMovieId?.toString(),
    companions = companions.map {
        WrappedCompanionResponse(
            memberId = it.memberId.toString(),
            sharedCount = it.sharedCount,
            closeness = it.closeness,
            ownPicksRated = it.ownPicksRated,
            ownPicksLiked = it.ownPicksLiked,
            theirPicksRated = it.theirPicksRated,
            theirPicksLiked = it.theirPicksLiked,
        )
    },
    splits = splits.map {
        WrappedSplitResponse(
            it.movieId.toString(),
            it.companionId.toString(),
            it.ownReview.toRating(),
            it.companionReview.toRating(),
        )
    },
    perfectMatchIds = perfectMatchIds.map { it.toString() },
    personality = personality?.let { WrappedPersonalityResponse(it.type.name, it.high, it.middle, it.low) },
    placedMovieCount = placedMovieCount,
    top = top.map { it.toResponse() },
    bottom = bottom.map { it.toResponse() },
)

private fun WrappedStats.LabelCount.toResponse() = LabelCountResponse(label, count)

private fun WrappedStats.GenreCount.toResponse() = WrappedGenreResponse(label, count, leaningMemberId.toString(), lean)

private fun WrappedStats.OptionCount.toResponse() = OptionCountResponse(optionId.toString(), count)

private fun WrappedStats.OwnRating.toResponse() = WrappedOwnRatingResponse(movieId.toString(), review.toRating())

private fun MovieReviewRow.toRating() = WrappedRatingResponse(qualityOptionId?.toString(), sentimentOptionId?.toString())

private fun MovieRow.toResponse() = WrappedMovieResponse(
    id = id.toString(),
    meetingId = meetingId.toString(),
    chosenById = chosenById.toString(),
    originalTitle = originalTitle,
    originalLanguage = originalLanguage,
    translations = translations.map { TranslationResponse(it.languageCode, it.countryCode, it.englishName, it.title) },
    customTitle = customTitle,
    displayTitlePreference = displayTitlePreference.name,
    displayLanguageCode = displayLanguageCode,
    year = year,
    director = director,
    runtimeMinutes = runtimeMinutes,
    imdbRating = imdbRating?.toDouble(),
    posterUrl = posterUrl,
)
