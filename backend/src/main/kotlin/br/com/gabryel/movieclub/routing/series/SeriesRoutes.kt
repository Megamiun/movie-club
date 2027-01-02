package br.com.gabryel.movieclub.routing.series

import br.com.gabryel.movieclub.db.repositories.dto.EpisodeReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeSearchRow
import br.com.gabryel.movieclub.db.repositories.dto.SeasonReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.SeasonRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesCatalogRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesRow
import br.com.gabryel.movieclub.db.repositories.dto.Translation
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.routing.actingMemberId
import br.com.gabryel.movieclub.routing.movie.TranslationResponse
import br.com.gabryel.movieclub.routing.requiredClubIdQuery
import br.com.gabryel.movieclub.routing.toDisplayTitlePreferenceOrBadRequest
import br.com.gabryel.movieclub.routing.toIntOrBadRequest
import br.com.gabryel.movieclub.routing.toUuidOrBadRequest
import br.com.gabryel.movieclub.routing.uuidPathParam
import br.com.gabryel.movieclub.routing.viewerMemberId
import br.com.gabryel.movieclub.service.EpisodeService
import br.com.gabryel.movieclub.service.SeasonService
import br.com.gabryel.movieclub.service.SeriesEpisodes
import br.com.gabryel.movieclub.service.SeriesService
import br.com.gabryel.movieclub.service.tmdb.TmdbTvSearchItem
import io.ktor.http.HttpStatusCode.Companion.Created
import io.ktor.server.auth.authenticate
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.patch
import io.ktor.server.routing.post
import io.ktor.server.routing.put

fun Route.seriesRoutes(seriesService: SeriesService, seasonService: SeasonService, episodeService: EpisodeService) {
    authenticate("auth-jwt", optional = true) {
        get("/clubs/{clubId}/series") {
            val series = seriesService.listSeries(call.uuidPathParam("clubId"), call.viewerMemberId())
            call.respond(series.map { it.toResponse() })
        }

        get("/series/{seriesId}") {
            val series = seriesService.getCatalog(call.uuidPathParam("seriesId"))
            call.respond(series.toCatalogResponse())
        }

        get("/series/{seriesId}/translations") {
            val series = seriesService.getCatalog(call.uuidPathParam("seriesId"))
            call.respond(series.translations.map { it.toResponse() })
        }

        get("/series/{seriesId}/reviews") {
            val reviews = seriesService.listReviews(
                call.uuidPathParam("seriesId"),
                call.requiredClubIdQuery(),
                call.viewerMemberId(),
            )
            call.respond(reviews.map { it.toResponse() })
        }

        get("/series/{seriesId}/seasons") {
            val seasons = seasonService.listSeasons(call.uuidPathParam("seriesId"))
            call.respond(seasons.map { it.toResponse() })
        }

        get("/seasons/{seasonId}") {
            val season = seasonService.getById(call.uuidPathParam("seasonId"))
            call.respond(season.toResponse())
        }

        get("/seasons/{seasonId}/siblings") {
            val seasons = seasonService.listSiblingSeasons(call.uuidPathParam("seasonId"))
            call.respond(seasons.map { it.toResponse() })
        }

        get("/seasons/{seasonId}/reviews") {
            val reviews = seasonService.listReviews(
                call.uuidPathParam("seasonId"),
                call.requiredClubIdQuery(),
                call.viewerMemberId(),
            )
            call.respond(reviews.map { it.toResponse() })
        }

        get("/seasons/{seasonId}/episodes") {
            val episodes = episodeService.listEpisodes(call.uuidPathParam("seasonId"))
            call.respond(episodes.map { it.toResponse() })
        }

        get("/meetings/{meetingId}/episodes") {
            val episodes = episodeService.listEpisodesForMeeting(call.uuidPathParam("meetingId"), call.viewerMemberId())
            call.respond(episodes.map { it.toResponse() })
        }
    }

    authenticate("auth-jwt") {
        get("/series/search") {
            val query = call.request.queryParameters["q"].orEmpty()
            val results = seriesService.searchSeries(query)
            call.respond(results.map { it.toResponse() })
        }

        post("/series/load-episodes") {
            val body = call.receive<LoadEpisodesRequest>()
            call.respond(seriesService.loadEpisodes(body.tmdbId.toIntOrBadRequest(), body.refresh).toResponse())
        }

        post("/clubs/{clubId}/series") {
            val body = call.receive<AddSeriesRequest>()
            val clubId = call.uuidPathParam("clubId")
            val actingMemberId = call.actingMemberId()
            val series = when {
                body.tmdbId != null ->
                    seriesService.addSeriesByTmdbId(clubId, actingMemberId, body.tmdbId.toIntOrBadRequest())
                body.imdbUrlOrId != null ->
                    seriesService.addSeries(clubId, actingMemberId, body.imdbUrlOrId)
                else -> throw BadRequestException("Either imdbUrlOrId or tmdbId is required")
            }
            call.respond(Created, series.toResponse())
        }

        get("/clubs/{clubId}/series/underway") {
            val seriesIds = episodeService.listUnderwaySeriesIds(call.uuidPathParam("clubId"), call.actingMemberId())
            call.respond(seriesIds.map { it.toString() })
        }

        get("/clubs/{clubId}/episodes/next-suggestions") {
            val results = episodeService.listNextSuggestions(call.uuidPathParam("clubId"), call.actingMemberId())
            call.respond(results.map { it.toResponse() })
        }

        patch("/clubs/{clubId}/series/{seriesId}") {
            val body = call.receive<UpdateSeriesRequest>()
            val series = seriesService.updateDisplayTitle(
                call.uuidPathParam("seriesId"),
                call.actingMemberId(),
                body.customTitle,
                body.preference.toDisplayTitlePreferenceOrBadRequest(),
                body.languageCode,
            )
            call.respond(series.toResponse())
        }

        post("/clubs/{clubId}/series/{seriesId}/import-seasons") {
            val created = seriesService.importSeasonsAndEpisodes(call.uuidPathParam("seriesId"), call.actingMemberId())
            call.respond(ImportSeasonsResponse(created))
        }

        put("/series/{seriesId}/review") {
            val body = call.receive<RateRequest>()
            val review = seriesService.rate(
                call.uuidPathParam("seriesId"),
                call.actingMemberId(),
                body.qualityOptionId?.toUuidOrBadRequest(),
                body.sentimentOptionId?.toUuidOrBadRequest(),
                body.comment,
            )
            call.respond(review.toResponse())
        }

        get("/series/{seriesId}/review") {
            val review = seriesService.findReview(
                call.uuidPathParam("seriesId"),
                call.requiredClubIdQuery(),
                call.actingMemberId(),
            )
            call.respond(review.toResponse())
        }

        patch("/series/{seriesId}/review/quality") {
            val body = call.receive<RateOptionRequest>()
            val actingMemberId = call.actingMemberId()
            val review = seriesService.rateQuality(
                call.uuidPathParam("seriesId"),
                actingMemberId,
                body.optionId?.toUuidOrBadRequest(),
                body.memberId?.toUuidOrBadRequest() ?: actingMemberId,
            )
            call.respond(review.toResponse())
        }

        patch("/series/{seriesId}/review/sentiment") {
            val body = call.receive<RateOptionRequest>()
            val actingMemberId = call.actingMemberId()
            val review = seriesService.rateSentiment(
                call.uuidPathParam("seriesId"),
                actingMemberId,
                body.optionId?.toUuidOrBadRequest(),
                body.memberId?.toUuidOrBadRequest() ?: actingMemberId,
            )
            call.respond(review.toResponse())
        }

        post("/series/{seriesId}/seasons") {
            val body = call.receive<AddSeasonRequest>()
            val season =
                seasonService.addSeason(call.uuidPathParam("seriesId"), call.actingMemberId(), body.number, body.title)
            call.respond(Created, season.toResponse())
        }

        put("/seasons/{seasonId}/review") {
            val body = call.receive<RateRequest>()
            val review = seasonService.rate(
                call.uuidPathParam("seasonId"),
                call.actingMemberId(),
                body.qualityOptionId?.toUuidOrBadRequest(),
                body.sentimentOptionId?.toUuidOrBadRequest(),
                body.comment,
            )
            call.respond(review.toResponse())
        }

        get("/seasons/{seasonId}/review") {
            val review = seasonService.findReview(
                call.uuidPathParam("seasonId"),
                call.requiredClubIdQuery(),
                call.actingMemberId(),
            )
            call.respond(review.toResponse())
        }

        patch("/seasons/{seasonId}/review/quality") {
            val body = call.receive<RateOptionRequest>()
            val actingMemberId = call.actingMemberId()
            val review = seasonService.rateQuality(
                call.uuidPathParam("seasonId"),
                actingMemberId,
                body.optionId?.toUuidOrBadRequest(),
                body.memberId?.toUuidOrBadRequest() ?: actingMemberId,
            )
            call.respond(review.toResponse())
        }

        patch("/seasons/{seasonId}/review/sentiment") {
            val body = call.receive<RateOptionRequest>()
            val actingMemberId = call.actingMemberId()
            val review = seasonService.rateSentiment(
                call.uuidPathParam("seasonId"),
                actingMemberId,
                body.optionId?.toUuidOrBadRequest(),
                body.memberId?.toUuidOrBadRequest() ?: actingMemberId,
            )
            call.respond(review.toResponse())
        }

        post("/seasons/{seasonId}/episodes") {
            val body = call.receive<AddEpisodeRequest>()
            val episode = episodeService.addEpisode(
                call.uuidPathParam("seasonId"),
                call.actingMemberId(),
                body.number,
                body.title,
                body.meetingId?.toUuidOrBadRequest(),
            )
            call.respond(Created, episode.toResponse())
        }

        post("/episodes/{episodeId}/refresh-metadata") {
            val episode = episodeService.refreshMetadata(call.uuidPathParam("episodeId"), call.actingMemberId())
            call.respond(episode.toResponse())
        }

        post("/meetings/{meetingId}/episodes") {
            val body = call.receive<AddMeetingEpisodesRequest>()
            val actingMemberId = call.actingMemberId()
            val episodes = episodeService.addToMeeting(
                body.episodeIds.map { it.toUuidOrBadRequest() },
                actingMemberId,
                call.uuidPathParam("meetingId"),
                body.chosenByMemberId?.toUuidOrBadRequest() ?: actingMemberId,
            )
            call.respond(episodes.map { it.toResponse() })
        }

        post("/episodes/{episodeId}/meetings/{meetingId}") {
            val episode = episodeService.assignToMeeting(
                call.uuidPathParam("episodeId"),
                call.actingMemberId(),
                call.uuidPathParam("meetingId"),
            )
            call.respond(episode.toResponse())
        }

        delete("/episodes/{episodeId}/meetings/{meetingId}") {
            val episode = episodeService.unassignFromMeeting(
                call.uuidPathParam("episodeId"),
                call.actingMemberId(),
                call.uuidPathParam("meetingId"),
            )
            call.respond(episode.toResponse())
        }

        put("/episodes/{episodeId}/review") {
            val body = call.receive<RateRequest>()
            val review = episodeService.rate(
                call.uuidPathParam("episodeId"),
                call.actingMemberId(),
                body.qualityOptionId?.toUuidOrBadRequest(),
                body.sentimentOptionId?.toUuidOrBadRequest(),
                body.comment,
            )
            call.respond(review.toResponse())
        }

        patch("/episodes/{episodeId}/review/quality") {
            val body = call.receive<RateOptionRequest>()
            val actingMemberId = call.actingMemberId()
            val review = episodeService.rateQuality(
                call.uuidPathParam("episodeId"),
                actingMemberId,
                body.optionId?.toUuidOrBadRequest(),
                body.memberId?.toUuidOrBadRequest() ?: actingMemberId,
            )
            call.respond(review.toResponse())
        }

        patch("/episodes/{episodeId}/review/sentiment") {
            val body = call.receive<RateOptionRequest>()
            val actingMemberId = call.actingMemberId()
            val review = episodeService.rateSentiment(
                call.uuidPathParam("episodeId"),
                actingMemberId,
                body.optionId?.toUuidOrBadRequest(),
                body.memberId?.toUuidOrBadRequest() ?: actingMemberId,
            )
            call.respond(review.toResponse())
        }

        get("/episodes/{episodeId}/review") {
            val review = episodeService.findReview(
                call.uuidPathParam("episodeId"),
                call.requiredClubIdQuery(),
                call.actingMemberId(),
            )
            call.respond(review.toResponse())
        }
    }
}

// Same param/reasoning as MovieRow.toResponse.
fun SeriesRow.toResponse(includeTranslations: Boolean = true) = SeriesResponse(
    id = id.toString(),
    globalSeriesId = globalSeriesId.toString(),
    clubId = clubId.toString(),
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
    genre = genre,
    originCountry = originCountry,
    productionCountries = productionCountries,
    imdbRating = imdbRating?.toPlainString(),
    creator = creator,
    posterS3Key = posterS3Key,
    posterUrl = posterUrl,
    mediaItemId = mediaItemId?.toString(),
)

private fun SeriesCatalogRow.toCatalogResponse() = SeriesCatalogResponse(
    id = globalSeriesId.toString(),
    imdbId = imdbId,
    tmdbId = tmdbId,
    originalTitle = originalTitle,
    originalLanguage = originalLanguage,
    translations = translations.map { it.toResponse() },
    year = year,
    genre = genre,
    originCountry = originCountry,
    productionCountries = productionCountries,
    imdbRating = imdbRating?.toPlainString(),
    creator = creator,
    posterUrl = posterUrl,
    status = status,
    mediaItemId = mediaItemId?.toString(),
)

private fun SeriesEpisodes.toResponse() = SeriesEpisodesResponse(
    series = series.toCatalogResponse(),
    seasons = seasons.map { season ->
        SeasonEpisodesResponse(season.toResponse(), episodesBySeason[season.id].orEmpty().map { it.toResponse() })
    },
)

private fun Translation.toResponse() = TranslationResponse(languageCode, countryCode, englishName, title)

private fun TmdbTvSearchItem.toResponse() = SeriesSearchResultResponse(
    tmdbId = id.toString(),
    title = name,
    originalTitle = originalName,
    year = year,
    posterUrl = posterPath?.let { "https://image.tmdb.org/t/p/w92$it" },
    creator = creator,
)

private fun EpisodeSearchRow.toResponse() = EpisodeSearchResultResponse(
    episodeId = episode.id.toString(),
    seasonId = episode.seasonId.toString(),
    series = EpisodeSearchSeriesTitleResponse(
        originalTitle = series.originalTitle,
        originalLanguage = series.originalLanguage,
        translations = series.translations.map { it.toResponse() },
        customTitle = series.customTitle,
        displayTitlePreference = series.displayTitlePreference.name,
        displayLanguageCode = series.displayLanguageCode,
    ),
    seasonNumber = seasonNumber,
    episodeNumber = episode.number,
    episodeTitle = episode.title,
)

fun SeasonRow.toResponse() = SeasonResponse(id.toString(), seriesId.toString(), number, title)

fun EpisodeRow.toResponse() = EpisodeResponse(
    id = id.toString(),
    seasonId = seasonId.toString(),
    number = number,
    title = title,
    airDate = airDate?.toString(),
    overview = overview,
    runtimeMinutes = runtimeMinutes,
    director = director,
    directorImdbId = directorImdbId,
    imdbId = imdbId,
    imdbRating = imdbRating?.toPlainString(),
    mediaItemId = mediaItemId?.toString(),
)

fun SeriesReviewRow.toResponse() = SeriesReviewResponse(
    seriesId.toString(),
    memberId.toString(),
    qualityOptionId?.toString(),
    sentimentOptionId?.toString(),
    comment,
)

fun SeasonReviewRow.toResponse() = SeasonReviewResponse(
    seasonId.toString(),
    memberId.toString(),
    qualityOptionId?.toString(),
    sentimentOptionId?.toString(),
    comment,
)

fun EpisodeReviewRow.toResponse() = EpisodeReviewResponse(
    episodeId.toString(),
    memberId.toString(),
    qualityOptionId?.toString(),
    sentimentOptionId?.toString(),
    comment,
)
