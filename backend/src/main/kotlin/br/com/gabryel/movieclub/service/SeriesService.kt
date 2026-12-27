package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.DisplayTitlePreference
import br.com.gabryel.movieclub.db.DisplayTitlePreference.CUSTOM
import br.com.gabryel.movieclub.db.DisplayTitlePreference.LANGUAGE
import br.com.gabryel.movieclub.db.EntityType.SERIES_REVIEW
import br.com.gabryel.movieclub.db.MediaItemType.SERIES
import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.RatingScaleType.SENTIMENT
import br.com.gabryel.movieclub.db.repositories.EpisodeRepository
import br.com.gabryel.movieclub.db.repositories.MediaItemRepository
import br.com.gabryel.movieclub.db.repositories.PersonRepository
import br.com.gabryel.movieclub.db.repositories.SeasonRepository
import br.com.gabryel.movieclub.db.repositories.SeriesRepository
import br.com.gabryel.movieclub.db.repositories.dto.MediaItemRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesCatalogRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesRow
import br.com.gabryel.movieclub.db.repositories.dto.TmdbSeriesMetadata
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.exception.ForbiddenException
import br.com.gabryel.movieclub.exception.NotFoundException
import br.com.gabryel.movieclub.service.omdb.OmdbClient
import br.com.gabryel.movieclub.service.omdb.OmdbSeasonEpisode
import br.com.gabryel.movieclub.service.tmdb.TmdbClient
import br.com.gabryel.movieclub.service.tmdb.TmdbEpisodeDetails
import br.com.gabryel.movieclub.service.tmdb.TmdbTvDetails
import br.com.gabryel.movieclub.service.tmdb.TmdbTvSearchItem
import br.com.gabryel.movieclub.service.tmdb.imdbIdIn
import br.com.gabryel.movieclub.service.tmdb.parseImdbId
import br.com.gabryel.movieclub.service.tmdb.toTmdbPosterUrl
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import java.math.BigDecimal
import kotlin.uuid.Uuid

class SeriesService(
    private val seriesRepository: SeriesRepository,
    private val clubService: ClubService,
    private val mediaItemRepository: MediaItemRepository,
    private val tmdbClient: TmdbClient,
    private val omdbClient: OmdbClient,
    private val seasonRepository: SeasonRepository,
    private val episodeRepository: EpisodeRepository,
    private val personRepository: PersonRepository,
    private val auditLogService: AuditLogService,
) {
    suspend fun searchSeries(query: String): List<TmdbTvSearchItem> {
        if (query.isBlank()) return emptyList()
        val trimmed = query.trim()
        val imdbId = imdbIdIn(trimmed)
        val results = if (imdbId != null) {
            val tmdbId = tmdbClient.findTvByImdbId(imdbId)?.id ?: return emptyList()
            listOfNotNull(tmdbClient.findTvById(tmdbId))
        } else {
            val byId = trimmed.toIntOrNull()?.let { tmdbClient.findTvById(it) }
            val byTitle = tmdbClient.searchTv(trimmed).filterNot { it.id == byId?.id }
            listOfNotNull(byId) + byTitle
        }
        return coroutineScope {
            results.map { item ->
                async { item.copy(creator = runCatching { tmdbClient.getTvDetails(item.id).creator }.getOrNull()) }
            }.awaitAll()
        }
    }

    suspend fun addSeries(clubId: Uuid, actingMemberId: Uuid, imdbUrlOrId: String): SeriesRow {
        clubService.requireMembership(clubId, actingMemberId)
        val imdbId = parseImdbId(imdbUrlOrId)
        val summary = tmdbClient.findTvByImdbId(imdbId)
            ?: throw BadRequestException("Could not find TMDB metadata for $imdbId")

        return createFromTmdb(clubId, actingMemberId, summary.id)
    }

    suspend fun addSeriesByTmdbId(clubId: Uuid, actingMemberId: Uuid, tmdbId: Int): SeriesRow {
        clubService.requireMembership(clubId, actingMemberId)
        return createFromTmdb(clubId, actingMemberId, tmdbId)
    }

    /** Populates the full Season/Episode catalog right away via [importSeasonsAndEpisodes], best-effort -- a TMDB
     * hiccup shouldn't fail the add, since that import is safe to re-run later to pick up what didn't come through. */
    private suspend fun createFromTmdb(clubId: Uuid, actingMemberId: Uuid, tmdbId: Int): SeriesRow {
        val details = tmdbClient.getTvDetails(tmdbId)
        val imdbId = details.externalIds?.imdbId
            ?: throw BadRequestException("TMDB series $tmdbId has no linked IMDB id")

        if (seriesRepository.findByClubAndImdbId(clubId, imdbId) != null)
            throw BadRequestException("This series has already been added to this club")

        val imdbRating = omdbClient.getImdbRating(imdbId)
        val metadata = details.toMetadata(tmdbId).copy(imdbRating = imdbRating, creatorPersonId = resolveCreatorPersonId(details))
        val mediaItem = linkMediaItem(details, tmdbId, imdbId, metadata, imdbRating)
        val series = seriesRepository.create(clubId, actingMemberId, imdbId, metadata, mediaItem.id)
        runCatching { importSeasonsAndEpisodes(series.id, actingMemberId) }
        return series
    }

    /** Ensures a MediaItem *and* the shared Series catalog row exist for [tmdbId] without adding it to any club --
     * used for a Watchlist-only add (`WatchlistService.fetchSeriesMediaItem`), so `resolveTitle`'s language
     * resolution has `originalLanguage`/`translations` to work with. Skips [importSeasonsAndEpisodes]: a Watchlist
     * entry isn't a followed series, just a MediaItem reference. */
    suspend fun findOrCreateCatalogMediaItem(tmdbId: Int): MediaItemRow {
        val details = tmdbClient.getTvDetails(tmdbId)
        val imdbId = details.externalIds?.imdbId
            ?: throw BadRequestException("TMDB series $tmdbId has no linked IMDB id")

        val imdbRating = omdbClient.getImdbRating(imdbId)
        val metadata = details.toMetadata(tmdbId).copy(imdbRating = imdbRating, creatorPersonId = resolveCreatorPersonId(details))
        val mediaItem = linkMediaItem(details, tmdbId, imdbId, metadata, imdbRating)
        seriesRepository.findOrCreateCatalogEntry(imdbId, metadata, mediaItem.id)
        return mediaItem
    }

    /** Same as [findOrCreateCatalogMediaItem], for a caller that only has [imdbId] and a possibly-null [knownTmdbId]
     * -- see [MovieService.refreshByImdbId]'s doc. */
    suspend fun refreshByImdbId(imdbId: String, knownTmdbId: String? = null): MediaItemRow {
        val tmdbId = knownTmdbId?.toIntOrNull()
            ?: tmdbClient.findTvByImdbId(imdbId)?.id
            ?: throw BadRequestException("Could not find TMDB metadata for $imdbId")
        return findOrCreateCatalogMediaItem(tmdbId)
    }

    suspend fun refreshMetadata(seriesId: Uuid, actingMemberId: Uuid): SeriesRow {
        val series = requireSeriesAccess(seriesId, actingMemberId)
        val summary = tmdbClient.findTvByImdbId(series.imdbId)
            ?: throw BadRequestException("Could not find TMDB metadata for ${series.imdbId}")

        val details = tmdbClient.getTvDetails(summary.id)
        val imdbRating = omdbClient.getImdbRating(series.imdbId)
        val metadata = details.toMetadata(summary.id).copy(imdbRating = imdbRating, creatorPersonId = resolveCreatorPersonId(details))
        val mediaItem = linkMediaItem(details, summary.id, series.imdbId, metadata, imdbRating)

        return seriesRepository.updateTmdbMetadata(seriesId, metadata, mediaItem.id)
    }

    /** Unlike director resolution, skips the IMDB-id lookup -- nothing yet reads a creator's IMDB id, so the extra
     * [TmdbClient.getPersonExternalIds] round trip isn't worth it. TMDB's own creator id still dedupes the person row. */
    private fun resolveCreatorPersonId(details: TmdbTvDetails): Uuid? {
        val creatorName = details.creator ?: return null
        return personRepository.findOrCreate(creatorName, details.creatorTmdbId?.toString()).id
    }

    private fun linkMediaItem(
        details: TmdbTvDetails,
        tmdbId: Int,
        imdbId: String,
        metadata: TmdbSeriesMetadata,
        imdbRating: BigDecimal?,
    ): MediaItemRow = mediaItemRepository.findOrCreate(
        type = SERIES,
        imdbId = imdbId,
        title = details.originalName,
        tmdbId = tmdbId.toString(),
        year = details.year,
        posterUrl = details.posterPath?.toTmdbPosterUrl(),
        imdbRating = imdbRating,
    )

    /** Bulk-imports every season/episode TMDB knows about for this series, including ones the club never watched.
     * Idempotent: re-running only inserts what's missing, never duplicates or renumbers an existing row -- title
     * identity is checked before number for every candidate (see below). Returns the count of rows created. */
    suspend fun importSeasonsAndEpisodes(seriesId: Uuid, actingMemberId: Uuid): Int {
        val series = requireSeriesAccess(seriesId, actingMemberId)
        val tmdbId = series.tmdbId?.toIntOrNull()
            ?: throw BadRequestException("Series has not been matched to TMDB yet")

        var created = 0
        tmdbClient.getTvDetails(tmdbId).seasons.forEach { seasonSummary ->
            val existingSeason = seasonRepository.listBySeries(series.globalSeriesId)
                .find { it.number == seasonSummary.seasonNumber }
            val season = existingSeason
                ?: seasonRepository.create(series.globalSeriesId, seasonSummary.seasonNumber).also { created++ }

            val tmdbEpisodes = tmdbClient.getSeasonDetails(tmdbId, seasonSummary.seasonNumber).episodes
            // OMDb is the numbering source of truth: some shows' TMDB entries number episodes by original
            // broadcast order rather than release order (e.g. Cowboy Bebop), which OMDb doesn't share. A TMDB
            // episode with no confident OMDb match falls back to TMDB's own number.
            val omdbEpisodes = omdbClient.getSeasonEpisodes(series.imdbId, seasonSummary.seasonNumber).orEmpty()
            val omdbMatches = matchOmdbEpisodes(tmdbEpisodes, omdbEpisodes)

            // Snapshotted once before the loop, not re-queried per episode: a two-parter's halves (e.g. "Jupiter
            // Jazz (1)"/"(2)") score above TITLE_MATCH_THRESHOLD against each other, so comparing against a sibling
            // created earlier in this same run silently treats the second half as a duplicate of the first (a real
            // bug caught against Cowboy Bebop). Numbers used this run are still tracked separately below, since an
            // unmatched entry's own TMDB number can still collide with another entry's freshly-corrected one.
            val episodesInSeason = episodeRepository.listBySeason(season.id)
            val numbersUsedThisRun = mutableSetOf<Int>()

            tmdbEpisodes.forEach episodeEntry@{ episodeEntry ->
                // Title identity always wins over number: an already-existing row is never treated as new just
                // because the number computed below doesn't match it.
                val alreadyExists = episodesInSeason.any { existing ->
                    existing.title != null && episodeTitleSimilarity(existing.title, episodeEntry.name) >= TITLE_MATCH_THRESHOLD
                }
                if (alreadyExists) return@episodeEntry

                val omdbMatch = omdbMatches[episodeEntry.episodeNumber]
                val correctedNumber = omdbMatch?.number ?: episodeEntry.episodeNumber

                fun numberTaken(n: Int) = episodesInSeason.any { it.number == n } || n in numbersUsedThisRun

                // Falls back to the TMDB number on a collision rather than failing the whole import -- (season,
                // number) is a real DB uniqueness constraint.
                val number = if (numberTaken(correctedNumber)) episodeEntry.episodeNumber else correctedNumber
                if (numberTaken(number)) return@episodeEntry
                numbersUsedThisRun += number

                val inserted = episodeRepository.create(season.id, number, episodeEntry.name)
                val directorPersonId = episodeEntry.director?.let {
                    personRepository.findOrCreate(it, episodeEntry.directorTmdbId?.toString()).id
                }
                val metadata = episodeEntry.toMetadata().copy(
                    directorPersonId = directorPersonId,
                    imdbId = omdbMatch?.imdbId,
                    imdbRating = omdbMatch?.imdbRating?.toBigDecimalOrNull(),
                )
                episodeRepository.updateTmdbMetadata(inserted.id, metadata)
                created++
            }
        }
        return created
    }

    fun listSeries(clubId: Uuid, viewerMemberId: Uuid?): List<SeriesRow> {
        clubService.readScope(clubId, viewerMemberId)
        return seriesRepository.listByClub(clubId)
    }

    fun getCatalog(globalSeriesId: Uuid): SeriesCatalogRow =
        seriesRepository.findCatalogById(globalSeriesId) ?: throw NotFoundException("Series not found")

    fun updateDisplayTitle(
        seriesId: Uuid,
        actingMemberId: Uuid,
        customTitle: String? = null,
        preference: DisplayTitlePreference,
        languageCode: String? = null,
    ): SeriesRow {
        requireSeriesAccess(seriesId, actingMemberId)
        if (preference == CUSTOM && customTitle.isNullOrBlank())
            throw BadRequestException("customTitle is required when preference is CUSTOM")
        if (preference == LANGUAGE && languageCode.isNullOrBlank())
            throw BadRequestException("languageCode is required when preference is LANGUAGE")

        return seriesRepository.updateDisplayTitle(seriesId, customTitle, preference, languageCode)
    }

    /** Ratings are per member per global series, so writes take the global id and only require that the acting
     * member is in some club following it -- the club is never a write parameter. */
    fun rate(
        globalSeriesId: Uuid,
        actingMemberId: Uuid,
        qualityOptionId: Uuid? = null,
        sentimentOptionId: Uuid? = null,
        comment: String? = null,
    ): SeriesReviewRow {
        val series = requireFollowingClub(globalSeriesId, actingMemberId)
        if (qualityOptionId != null) clubService.validateRatingOption(series.clubId, qualityOptionId, QUALITY)
        if (sentimentOptionId != null) clubService.validateRatingOption(series.clubId, sentimentOptionId, SENTIMENT)
        val previous = seriesRepository.findReview(series.globalSeriesId, actingMemberId)
        val updated =
            seriesRepository.upsertReview(series.globalSeriesId, actingMemberId, qualityOptionId, sentimentOptionId, comment)
        logReviewChanges(series.clubId, series.globalSeriesId, actingMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Sets only the quality rating, leaving sentiment/comment untouched -- same atomic-upsert reasoning as
     * [MovieService.rateQuality]. [targetMemberId] isn't restricted to the acting member: any club member may
     * correct another's quality/sentiment pick. [rate] (comment-inclusive) has no such parameter, keeping comments
     * self-only. */
    fun rateQuality(
        globalSeriesId: Uuid,
        actingMemberId: Uuid,
        qualityOptionId: Uuid?,
        targetMemberId: Uuid = actingMemberId,
    ): SeriesReviewRow {
        val series = requireFollowingClub(globalSeriesId, actingMemberId)
        if (targetMemberId != actingMemberId) clubService.requireMembership(series.clubId, targetMemberId)
        if (qualityOptionId != null) clubService.validateRatingOption(series.clubId, qualityOptionId, QUALITY)
        val previous = seriesRepository.findReview(series.globalSeriesId, targetMemberId)
        val updated = seriesRepository.updateReviewQuality(series.globalSeriesId, targetMemberId, qualityOptionId)
        logReviewChanges(series.clubId, series.globalSeriesId, targetMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Same as [rateQuality], for the sentiment rating instead. */
    fun rateSentiment(
        globalSeriesId: Uuid,
        actingMemberId: Uuid,
        sentimentOptionId: Uuid?,
        targetMemberId: Uuid = actingMemberId,
    ): SeriesReviewRow {
        val series = requireFollowingClub(globalSeriesId, actingMemberId)
        if (targetMemberId != actingMemberId) clubService.requireMembership(series.clubId, targetMemberId)
        if (sentimentOptionId != null) clubService.validateRatingOption(series.clubId, sentimentOptionId, SENTIMENT)
        val previous = seriesRepository.findReview(series.globalSeriesId, targetMemberId)
        val updated = seriesRepository.updateReviewSentiment(series.globalSeriesId, targetMemberId, sentimentOptionId)
        logReviewChanges(series.clubId, series.globalSeriesId, targetMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Logs one history row per review field that actually changed -- see
     * [br.com.gabryel.movieclub.service.MovieService.logReviewChanges]'s doc for the full rationale. */
    private fun logReviewChanges(
        clubId: Uuid,
        globalSeriesId: Uuid,
        subjectMemberId: Uuid,
        changedBy: Uuid,
        previous: SeriesReviewRow?,
        updated: SeriesReviewRow,
    ) {
        if (previous?.qualityOptionId != updated.qualityOptionId) {
            auditLogService.record(
                clubId = clubId,
                entityType = SERIES_REVIEW,
                entityId = globalSeriesId,
                field = "qualityOptionId",
                changedBy = changedBy,
                subjectMemberId = subjectMemberId,
                oldValue = mapOf("optionId" to previous?.qualityOptionId?.toString()),
                newValue = mapOf("optionId" to updated.qualityOptionId?.toString()),
            )
        }
        if (previous?.sentimentOptionId != updated.sentimentOptionId) {
            auditLogService.record(
                clubId = clubId,
                entityType = SERIES_REVIEW,
                entityId = globalSeriesId,
                field = "sentimentOptionId",
                changedBy = changedBy,
                subjectMemberId = subjectMemberId,
                oldValue = mapOf("optionId" to previous?.sentimentOptionId?.toString()),
                newValue = mapOf("optionId" to updated.sentimentOptionId?.toString()),
            )
        }
        if (previous?.comment != updated.comment) {
            auditLogService.record(
                clubId = clubId,
                entityType = SERIES_REVIEW,
                entityId = globalSeriesId,
                field = "comment",
                changedBy = changedBy,
                subjectMemberId = subjectMemberId,
                oldValue = mapOf("value" to previous?.comment),
                newValue = mapOf("value" to updated.comment),
            )
        }
    }

    /** Ratings are only visible from a club context: [clubId] scopes it, and [ReadScope] decides which of that
     * club's members' ratings the viewer can see. */
    fun listReviews(globalSeriesId: Uuid, clubId: Uuid, viewerMemberId: Uuid?): List<SeriesReviewRow> {
        val scope = clubService.readScope(clubId, viewerMemberId)
        return seriesRepository.listReviews(globalSeriesId).filter { scope.canSeeRatingsOf(it.memberId) }
    }

    /** The acting member's own review -- an all-null placeholder, never a 404, when they haven't rated yet, so the
     * frontend can always render a review-shaped object. */
    fun findReview(globalSeriesId: Uuid, clubId: Uuid, actingMemberId: Uuid): SeriesReviewRow {
        clubService.readScope(clubId, actingMemberId)
        return seriesRepository.findReview(globalSeriesId, actingMemberId)
            ?: SeriesReviewRow(globalSeriesId, actingMemberId)
    }

    private fun requireFollowingClub(globalSeriesId: Uuid, actingMemberId: Uuid): SeriesRow =
        seriesRepository.findClubSeriesForMember(globalSeriesId, actingMemberId)
            ?: throw ForbiddenException("Not a member of a club following this series")

    private fun requireSeriesAccess(seriesId: Uuid, actingMemberId: Uuid): SeriesRow {
        val series = seriesRepository.findById(seriesId)
            ?: throw NotFoundException("Series not found")
        clubService.requireMembership(series.clubId, actingMemberId)
        return series
    }
}

/** Below this, two titles are treated as unrelated rather than the same episode described slightly differently --
 * picked so formatting drift (e.g. "Jupiter Jazz (1)" vs "Jupiter Jazz: Part 1", 0.75) matches while a two-parter's
 * other half (0.4) doesn't. Not private: [br.com.gabryel.movieclub.service.csvimport.ImportService] reuses it. */
const val TITLE_MATCH_THRESHOLD = 0.5

/** Token-set (Jaccard) similarity in `[0,1]` between two episode titles. Chosen over character-level distance
 * since the drift between TMDB/OMDb titles is whole inserted/reworded words ("(1)" vs ": Part 1"). */
fun episodeTitleSimilarity(a: String, b: String): Double {
    val left = normalizeEpisodeTitle(a)
    val right = normalizeEpisodeTitle(b)
    if (left.isEmpty() || right.isEmpty()) return 0.0
    return left.intersect(right).size.toDouble() / left.union(right).size
}

private fun normalizeEpisodeTitle(title: String): Set<String> =
    title.lowercase().split(Regex("[^a-z0-9]+")).filterNot { it.isBlank() }.toSet()

/** Pairs each TMDB season episode with the OMDb episode describing the same story, by title -- recovers OMDb's
 * canonical episode number and `imdb_id` for shows where TMDB's own numbering doesn't match. Greedy highest-
 * similarity-first assignment so no OMDb episode is claimed by two different TMDB episodes (relevant for
 * two-parters, whose titles are otherwise near-identical). A match below [TITLE_MATCH_THRESHOLD] is omitted
 * entirely; callers fall back to TMDB's own number for it. */
fun matchOmdbEpisodes(
    tmdbEpisodes: List<TmdbEpisodeDetails>,
    omdbEpisodes: List<OmdbSeasonEpisode>,
): Map<Int, OmdbSeasonEpisode> {
    val candidates = tmdbEpisodes
        .flatMap { tmdb -> omdbEpisodes.map { omdb -> Triple(tmdb, omdb, episodeTitleSimilarity(tmdb.name, omdb.title)) } }
        .filter { (_, omdb, score) -> score >= TITLE_MATCH_THRESHOLD && omdb.number != null }
        .sortedByDescending { it.third }

    val matches = mutableMapOf<Int, OmdbSeasonEpisode>()
    val usedOmdbIds = mutableSetOf<String>()
    for ((tmdb, omdb, _) in candidates) {
        if (tmdb.episodeNumber in matches) continue
        if (omdb.imdbId in usedOmdbIds) continue
        matches[tmdb.episodeNumber] = omdb
        usedOmdbIds += omdb.imdbId
    }
    return matches
}
