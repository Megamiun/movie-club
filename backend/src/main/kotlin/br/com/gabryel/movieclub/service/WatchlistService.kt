package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.EntityType.WATCHLIST_ENTRY
import br.com.gabryel.movieclub.db.MediaItemType
import br.com.gabryel.movieclub.db.MediaItemType.EPISODE
import br.com.gabryel.movieclub.db.MediaItemType.MOVIE
import br.com.gabryel.movieclub.db.MediaItemType.SERIES
import br.com.gabryel.movieclub.db.repositories.MovieRepository
import br.com.gabryel.movieclub.db.repositories.SeriesRepository
import br.com.gabryel.movieclub.db.repositories.WatchlistRepository
import br.com.gabryel.movieclub.db.repositories.dto.MediaItemRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.WatchlistEntryRow
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.exception.ForbiddenException
import br.com.gabryel.movieclub.exception.NotFoundException
import br.com.gabryel.movieclub.service.tmdb.TmdbClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import org.slf4j.LoggerFactory
import kotlin.uuid.Uuid

private val logger = LoggerFactory.getLogger("WatchlistService")

class WatchlistService(
    private val watchlistRepository: WatchlistRepository,
    private val clubService: ClubService,
    private val movieRepository: MovieRepository,
    private val seriesRepository: SeriesRepository,
    private val tmdbClient: TmdbClient,
    private val movieService: MovieService,
    private val seriesService: SeriesService,
    private val episodeService: EpisodeService,
    private val auditLogService: AuditLogService,
    private val backgroundScope: CoroutineScope,
) {
    /** Any club member may add to any member's list. Only [deleteEntry] is owner-only. */
    suspend fun addEntry(
        clubId: Uuid,
        actingMemberId: Uuid,
        type: MediaItemType,
        tmdbId: String,
        targetMemberId: Uuid = actingMemberId,
    ): WatchlistEntryRow {
        clubService.requireMembership(clubId, actingMemberId)
        clubService.requireMembership(clubId, targetMemberId)
        val id = tmdbId.toIntOrNull() ?: throw BadRequestException("Invalid tmdbId")

        val mediaItem = when (type) {
            MOVIE -> fetchMovieMediaItem(id)
            SERIES -> fetchSeriesMediaItem(id)
            EPISODE -> throw BadRequestException("Episodes cannot be added to the watchlist yet")
        }

        if (watchlistRepository.findByClubMemberAndMediaItem(clubId, targetMemberId, mediaItem.id) != null)
            throw BadRequestException("This is already in that watchlist")

        val entry = watchlistRepository.create(clubId, targetMemberId, mediaItem.id)
        auditLogService.record(
            clubId = clubId,
            entityType = WATCHLIST_ENTRY,
            entityId = entry.id,
            field = "created",
            changedBy = actingMemberId,
            subjectMemberId = targetMemberId,
            newValue = mapOf("mediaItemId" to mediaItem.id.toString(), "type" to type.name),
        )
        if (type == SERIES) importEpisodesInBackground(mediaItem)
        return enrichCatalogTitle(entry)
    }

    /** A long series takes several requests per season, too slow to hold up the add. */
    private fun importEpisodesInBackground(mediaItem: MediaItemRow) {
        backgroundScope.launch {
            runCatching { seriesService.importCatalogEpisodes(mediaItem.id) }
                .onFailure { logger.warn("Failed to import the episodes of series {}", mediaItem.imdbId, it) }
        }
    }

    private suspend fun fetchMovieMediaItem(tmdbId: Int): MediaItemRow = movieService.findOrCreateCatalogMediaItem(tmdbId)

    private suspend fun fetchSeriesMediaItem(tmdbId: Int): MediaItemRow = seriesService.findOrCreateCatalogMediaItem(tmdbId)

    suspend fun listEntries(clubId: Uuid, viewerMemberId: Uuid?): List<WatchlistEntryRow> {
        val scope = clubService.readScope(clubId, viewerMemberId)
        return enrichCatalogTitles(watchlistRepository.listByClub(clubId).filter { scope.canSeeWatchlistOf(it.memberId) })
    }

    /** Moves [entryId] to [targetPosition] in its owner's mixed movie/series list, clamped to bounds. Any club member may reorder. */
    suspend fun moveEntry(entryId: Uuid, actingMemberId: Uuid, targetPosition: Int): WatchlistEntryRow {
        val entry = watchlistRepository.findById(entryId) ?: throw NotFoundException("Watchlist entry not found")
        clubService.requireMembership(entry.clubId, actingMemberId)

        val siblings = watchlistRepository.listByClub(entry.clubId)
            .filter { it.memberId == entry.memberId }
            .sortedBy { it.position }
            .toMutableList()

        val currentIndex = siblings.indexOfFirst { it.id == entryId }
        val newIndex = targetPosition.coerceIn(0, siblings.lastIndex)
        if (currentIndex != newIndex) {
            siblings.add(newIndex, siblings.removeAt(currentIndex))
            siblings.forEachIndexed { index, sibling ->
                if (sibling.position != index) watchlistRepository.updatePosition(sibling.id, index)
            }
            auditLogService.record(
                clubId = entry.clubId,
                entityType = WATCHLIST_ENTRY,
                entityId = entryId,
                field = "position",
                changedBy = actingMemberId,
                subjectMemberId = entry.memberId,
                oldValue = mapOf("position" to currentIndex.toString()),
                newValue = mapOf("position" to newIndex.toString()),
            )
        }
        return enrichCatalogTitle(watchlistRepository.findById(entryId)!!)
    }

    fun deleteEntry(entryId: Uuid, actingMemberId: Uuid) {
        val entry = requireOwnedEntry(entryId, actingMemberId)
        watchlistRepository.delete(entry.id)
        logEntryDeleted(entry, actingMemberId)
    }

    private fun logEntryDeleted(entry: WatchlistEntryRow, actingMemberId: Uuid) {
        auditLogService.record(
            clubId = entry.clubId,
            entityType = WATCHLIST_ENTRY,
            entityId = entry.id,
            field = "deleted",
            changedBy = actingMemberId,
            subjectMemberId = entry.memberId,
            oldValue = mapOf("mediaItemId" to entry.mediaItemId.toString(), "type" to entry.type.name),
        )
    }

    /** Like [deleteEntry], but any club member may schedule an entry onto a meeting. Atomic, so the owner check can't fail between add and delete. */
    suspend fun moveEntryToMeeting(entryId: Uuid, meetingId: Uuid, actingMemberId: Uuid): MovieRow {
        val entry = watchlistRepository.findById(entryId) ?: throw NotFoundException("Watchlist entry not found")
        clubService.requireMembership(entry.clubId, actingMemberId)
        if (entry.type != MOVIE) throw BadRequestException("Only movies can be moved to a meeting")

        val movie = movieService.addMovie(meetingId, actingMemberId, entry.imdbId)
        watchlistRepository.delete(entry.id)
        logEntryDeleted(entry, actingMemberId)
        return movie
    }

    /**
     * Schedules episodes of a series entry, by meeting. The entry goes only when the club has nothing of the series left to
     * schedule, specials included. Returns whether it did. Any club member may do it, as with [moveEntryToMeeting].
     */
    fun scheduleSeries(
        entryId: Uuid,
        actingMemberId: Uuid,
        episodeIdsByMeeting: Map<Uuid, List<Uuid>>,
        chosenById: Uuid? = null,
    ): Boolean {
        val entry = watchlistRepository.findById(entryId) ?: throw NotFoundException("Watchlist entry not found")
        if (entry.type != SERIES) throw BadRequestException("Only series have episodes to schedule")
        val series = seriesRepository.findCatalogByMediaItemId(entry.mediaItemId)
            ?: throw NotFoundException("Series not found")

        episodeService.schedule(entry.clubId, actingMemberId, episodeIdsByMeeting, chosenById ?: entry.memberId)
        if (episodeService.hasUnscheduledEpisodes(entry.clubId, series.globalSeriesId)) return false
        watchlistRepository.delete(entry.id)
        logEntryDeleted(entry, actingMemberId)
        return true
    }

    private fun requireOwnedEntry(entryId: Uuid, actingMemberId: Uuid): WatchlistEntryRow {
        val entry = watchlistRepository.findById(entryId)
            ?: throw NotFoundException("Watchlist entry not found")

        clubService.requireMembership(entry.clubId, actingMemberId)
        if (entry.memberId != actingMemberId)
            throw ForbiddenException("Only the owner can modify this watchlist entry")

        return entry
    }

    /** Fills language fields from each entry's catalog row, creating any missing row so titles resolve on the next load. */
    private suspend fun enrichCatalogTitles(entries: List<WatchlistEntryRow>): List<WatchlistEntryRow> {
        val movieMediaItemIds = entries.filter { it.type == MOVIE }.map { it.mediaItemId }
        val seriesMediaItemIds = entries.filter { it.type == SERIES }.map { it.mediaItemId }
        var movieCatalogInfo = movieRepository.findCatalogTitleInfoByMediaItemIds(movieMediaItemIds)
        var seriesCatalogInfo = seriesRepository.findCatalogTitleInfoByMediaItemIds(seriesMediaItemIds)

        val missing = entries.filter { entry ->
            when (entry.type) {
                MOVIE -> entry.mediaItemId !in movieCatalogInfo
                SERIES -> entry.mediaItemId !in seriesCatalogInfo
                EPISODE -> false
            }
        }
        if (missing.isNotEmpty()) {
            backfillMissingCatalogRows(missing)
            movieCatalogInfo = movieRepository.findCatalogTitleInfoByMediaItemIds(movieMediaItemIds)
            seriesCatalogInfo = seriesRepository.findCatalogTitleInfoByMediaItemIds(seriesMediaItemIds)
        }

        return entries.map { entry ->
            val info = when (entry.type) {
                MOVIE -> movieCatalogInfo[entry.mediaItemId]
                SERIES -> seriesCatalogInfo[entry.mediaItemId]
                EPISODE -> null
            } ?: return@map entry
            entry.copy(originalLanguage = info.originalLanguage, translations = info.translations, originCountry = info.originCountry)
        }
    }

    /** Re-runs find-or-create for [missing] entries concurrently. Best-effort per entry. */
    private suspend fun backfillMissingCatalogRows(missing: List<WatchlistEntryRow>) = coroutineScope {
        missing.map { entry ->
            async {
                runCatching {
                    when (entry.type) {
                        MOVIE -> movieService.refreshByImdbId(entry.imdbId)
                        SERIES -> seriesService.refreshByImdbId(entry.imdbId)
                        EPISODE -> Unit
                    }
                }
            }
        }.awaitAll()
    }

    private suspend fun enrichCatalogTitle(entry: WatchlistEntryRow): WatchlistEntryRow = enrichCatalogTitles(listOf(entry)).single()
}
