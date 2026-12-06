package br.com.gabryel.movieclub.routing.mediaitem

import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.routing.uuidPathParam
import br.com.gabryel.movieclub.service.MediaItemService
import br.com.gabryel.movieclub.service.tmdb.TmdbClient
import io.ktor.http.ContentType
import io.ktor.server.auth.authenticate
import io.ktor.server.response.respond
import io.ktor.server.response.respondBytes
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import io.ktor.server.routing.post

/** `/image-proxy`: re-serves TMDB poster bytes same-origin so the month-share-image `<canvas>` export isn't tainted
 * by TMDB's CORS-less CDN. Unauthenticated (posters are already public) but restricted to TMDB's image host to
 * avoid becoming an open SSRF proxy.
 *
 * `/refresh-metadata` consolidates what used to be three per-type routes -- see [MediaItemService] for why. */
fun Route.mediaItemRoutes(tmdbClient: TmdbClient, mediaItemService: MediaItemService) {
    get("/media-items/image-proxy") {
        val url = call.request.queryParameters["url"] ?: throw BadRequestException("Missing url parameter")
        if (!url.startsWith("https://image.tmdb.org/")) {
            throw BadRequestException("Only TMDB image URLs can be proxied")
        }

        val bytes = tmdbClient.fetchImageBytes(url)
        call.respondBytes(bytes, ContentType.Image.JPEG)
    }

    authenticate("auth-jwt") {
        post("/media-items/{mediaItemId}/refresh-metadata") {
            val mediaItem = mediaItemService.refreshMetadata(call.uuidPathParam("mediaItemId"))
            call.respond(mediaItem.toResponse())
        }
    }
}
