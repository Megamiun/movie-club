package br.com.gabryel.movieclub.routing.dashboard

import br.com.gabryel.movieclub.routing.toLocalDateOrBadRequest
import br.com.gabryel.movieclub.routing.toUuidOrBadRequest
import br.com.gabryel.movieclub.routing.uuidPathParam
import br.com.gabryel.movieclub.routing.viewerMemberId
import br.com.gabryel.movieclub.service.Bucket
import br.com.gabryel.movieclub.service.ChooserCount
import br.com.gabryel.movieclub.service.DashboardService
import br.com.gabryel.movieclub.service.DashboardStats
import br.com.gabryel.movieclub.service.MemberProfile
import br.com.gabryel.movieclub.service.MovieHighlight
import br.com.gabryel.movieclub.service.UnanimousPick
import io.ktor.server.auth.authenticate
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get

fun Route.dashboardRoutes(dashboardService: DashboardService) {
    authenticate("auth-jwt", optional = true) {
        get("/clubs/{clubId}/dashboard") {
            val from = call.request.queryParameters["from"]?.toLocalDateOrBadRequest()
            val to = call.request.queryParameters["to"]?.toLocalDateOrBadRequest()
            val includeUnrated = call.request.queryParameters["includeUnrated"] == "true"
            val memberId = call.request.queryParameters["memberId"]?.toUuidOrBadRequest()
            val stats = dashboardService.getDashboard(
                call.uuidPathParam("clubId"),
                call.viewerMemberId(),
                from,
                to,
                includeUnrated,
                memberId,
            )
            call.respond(stats.toResponse())
        }
    }
}

private fun DashboardStats.toResponse() = DashboardResponse(
    movieCount = movieCount,
    chosenMovieCount = chosenMovieCount,
    chosenRuntimeMinutes = chosenRuntimeMinutes,
    totalRuntimeMinutes = totalRuntimeMinutes,
    averageRuntimeMinutes = averageRuntimeMinutes,
    longestMovies = longestMovies.map { it.toResponse() },
    shortestMovies = shortestMovies.map { it.toResponse() },
    genreCounts = genreCounts.map { it.toResponse() },
    countryCounts = countryCounts.map { it.toResponse() },
    releaseYearBuckets = releaseYearBuckets.map { it.toResponse() },
    qualityDistribution = qualityDistribution.map { it.toResponse() },
    sentimentDistribution = sentimentDistribution.map { it.toResponse() },
    imdbBuckets = imdbBuckets.map { it.toResponse() },
    averageImdbRating = averageImdbRating,
    highestImdbMovies = highestImdbMovies.map { it.toResponse() },
    lowestImdbMovies = lowestImdbMovies.map { it.toResponse() },
    memberProfiles = memberProfiles.map { it.toResponse() },
    unanimousTopPicks = unanimousTopPicks.map { it.toResponse() },
)

private fun MovieHighlight.toResponse() = MovieHighlightResponse(
    movieId = movieId.toString(),
    originalTitle = originalTitle,
    originalLanguage = originalLanguage,
    customTitle = customTitle,
    displayTitlePreference = displayTitlePreference.name,
    displayLanguageCode = displayLanguageCode,
    chosenById = chosenById?.toString(),
    detail = detail,
)

private fun Bucket.toResponse() = BucketResponse(
    label = label,
    count = count,
    chooserCounts = chooserCounts.map { it.toResponse() },
    movies = movies.map { it.toResponse() },
)

private fun ChooserCount.toResponse() = ChooserCountResponse(memberId.toString(), count)

private fun MemberProfile.toResponse() = MemberProfileResponse(
    memberId = memberId.toString(),
    displayName = displayName,
    color = color,
    photoUrl = photoUrl,
    topQualityMovies = topQualityMovies.map { it.toResponse() },
    bottomQualityMovies = bottomQualityMovies.map { it.toResponse() },
    mostPickedGenres = mostPickedGenres,
    bestLikedGenres = bestLikedGenres,
)

private fun UnanimousPick.toResponse() = UnanimousPickResponse(movie.toResponse(), raterCount)
