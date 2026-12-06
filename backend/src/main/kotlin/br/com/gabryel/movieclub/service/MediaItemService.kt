package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.MediaItemType.EPISODE
import br.com.gabryel.movieclub.db.MediaItemType.MOVIE
import br.com.gabryel.movieclub.db.MediaItemType.SERIES
import br.com.gabryel.movieclub.db.repositories.EpisodeRepository
import br.com.gabryel.movieclub.db.repositories.MediaItemRepository
import br.com.gabryel.movieclub.db.repositories.dto.MediaItemRow
import br.com.gabryel.movieclub.exception.NotFoundException
import kotlin.uuid.Uuid

/** Consolidates "refresh this thing's TMDB/OMDb metadata" onto one shared entry point instead of a near-identical
 * route per type. Deliberately not club-access-checked, unlike the routes it replaces -- a MediaItem is global, so
 * "which club's membership" isn't well-defined; `MediaItemRoutes` gates this behind plain authentication only.
 *
 * Episode's own `POST /episodes/{episodeId}/refresh-metadata` route still exists alongside this one -- an
 * episode's `media_item_id` is only populated as the *result* of a successful refresh, so a never-yet-refreshed
 * episode has no MediaItem for this endpoint to address. Once it has been refreshed once, it works through here too. */
class MediaItemService(
    private val mediaItemRepository: MediaItemRepository,
    private val episodeRepository: EpisodeRepository,
    private val movieService: MovieService,
    private val seriesService: SeriesService,
    private val episodeService: EpisodeService,
) {
    suspend fun refreshMetadata(mediaItemId: Uuid): MediaItemRow {
        val mediaItem = mediaItemRepository.findById(mediaItemId) ?: throw NotFoundException("Media item not found")
        when (mediaItem.type) {
            // refreshByImdbId re-resolves a tmdbId via TMDB search when the cached one is missing/blank, rather
            // than failing outright -- a MediaItem predating reliable tmdbId tracking can have a null one here.
            MOVIE -> movieService.refreshByImdbId(mediaItem.imdbId, mediaItem.tmdbId)
            SERIES -> seriesService.refreshByImdbId(mediaItem.imdbId, mediaItem.tmdbId)
            // An episode's TMDB fetch needs its own row/season/series, so this resolves back to that row instead
            // of duplicating the fetch logic here.
            EPISODE -> episodeService.refreshCatalogMetadata(
                episodeRepository.findIdByMediaItemId(mediaItemId)
                    ?: throw NotFoundException("Episode not found for this media item"),
            )
        }
        return mediaItemRepository.findById(mediaItemId)!!
    }
}
