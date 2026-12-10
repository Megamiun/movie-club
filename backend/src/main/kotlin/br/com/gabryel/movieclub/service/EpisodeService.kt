package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.EntityType.EPISODE_REVIEW
import br.com.gabryel.movieclub.db.EntityType.MEETING_EPISODE
import br.com.gabryel.movieclub.db.MediaItemType.EPISODE
import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.RatingScaleType.SENTIMENT
import br.com.gabryel.movieclub.db.repositories.EpisodeRepository
import br.com.gabryel.movieclub.db.repositories.MediaItemRepository
import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.PersonRepository
import br.com.gabryel.movieclub.db.repositories.SeasonRepository
import br.com.gabryel.movieclub.db.repositories.SeriesRepository
import br.com.gabryel.movieclub.db.repositories.WatchlistRepository
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeSearchRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeSearchSeriesTitle
import br.com.gabryel.movieclub.db.repositories.dto.SeasonRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesRow
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.exception.ForbiddenException
import br.com.gabryel.movieclub.exception.NotFoundException
import br.com.gabryel.movieclub.service.omdb.OmdbClient
import br.com.gabryel.movieclub.service.tmdb.TmdbClient
import kotlin.uuid.Uuid

private val ENDED_STATUSES = setOf("Ended", "Canceled")

class EpisodeService(
    private val episodeRepository: EpisodeRepository,
    private val seasonRepository: SeasonRepository,
    private val seriesRepository: SeriesRepository,
    private val meetingRepository: MeetingRepository,
    private val clubService: ClubService,
    private val tmdbClient: TmdbClient,
    private val omdbClient: OmdbClient,
    private val watchlistRepository: WatchlistRepository,
    private val personRepository: PersonRepository,
    private val mediaItemRepository: MediaItemRepository,
    private val auditLogService: AuditLogService,
) {
    /** Unlike [MovieService.addMovie]/`SeriesService.addSeries`, TMDB enrichment here is always best-effort: an
     * episode has no id of its own to look up by, only the parent series' `tmdbId`, so a lookup failure never
     * blocks creation. [meetingId], if given, is assigned right away -- "add and schedule in one step" (CSV import). */
    suspend fun addEpisode(
        seasonId: Uuid,
        actingMemberId: Uuid,
        number: Int,
        title: String? = null,
        meetingId: Uuid? = null,
    ): EpisodeRow {
        requireClubSeriesForSeason(seasonId, actingMemberId)
        val episode = episodeRepository.create(seasonId, number, title)
        if (meetingId != null) assignToMeeting(episode.id, actingMemberId, meetingId)
        return runCatching { refreshMetadata(episode.id, actingMemberId) }.getOrDefault(episode)
    }

    /** Manual/explicit refresh -- unlike [addEpisode]'s best-effort enrichment, this throws on a TMDB miss so the
     * caller learns why it failed. Just the access check; the fetch-and-persist logic lives in [refreshCatalogMetadata]. */
    suspend fun refreshMetadata(episodeId: Uuid, actingMemberId: Uuid): EpisodeRow {
        val episode = episodeRepository.findById(episodeId) ?: throw NotFoundException("Episode not found")
        requireClubSeriesForMember(season(episode.seasonId).seriesId, actingMemberId)
        return refreshCatalogMetadata(episodeId)
    }

    /** Same fetch as [refreshMetadata], minus the club-membership check -- used by `MediaItemService`'s
     * consolidated refresh endpoint and `MetadataRefreshJob`, neither of which has a club member to check against.
     * Resolves the parent series by its *global* id for the same reason. Also links the episode's own MediaItem
     * once TMDB resolves an `imdb_id`; before that there's nothing to key one on, so linking stays skipped. */
    suspend fun refreshCatalogMetadata(episodeId: Uuid): EpisodeRow {
        val episode = episodeRepository.findById(episodeId) ?: throw NotFoundException("Episode not found")
        val season = season(episode.seasonId)
        val series = seriesRepository.findGlobalCatalogById(season.seriesId)
            ?: throw NotFoundException("Series not found")
        val tmdbId = series.tmdbId?.toIntOrNull()
            ?: throw BadRequestException("Series has not been matched to TMDB yet")

        // episode.number can be OMDb's corrected number rather than TMDB's own (see importSeasonsAndEpisodes) --
        // once imdb_id is known, resolve TMDB's own (season, episode) location directly instead of trusting the
        // stored number as a TMDB path segment. Falls back to season.number/episode.number when imdb_id isn't known yet.
        val (tmdbSeasonNumber, tmdbEpisodeNumber) = episode.imdbId?.let { imdbId ->
            val found = tmdbClient.findEpisodeByImdbId(imdbId)
                ?: throw BadRequestException("Could not find TMDB metadata for $imdbId")
            found.seasonNumber to found.episodeNumber
        } ?: (season.number to episode.number)

        val details = tmdbClient.getEpisodeDetails(tmdbId, tmdbSeasonNumber, tmdbEpisodeNumber)
        val directorPersonId = resolveDirectorPersonId(details.director, details.directorTmdbId)
        val imdbRating = details.imdbId?.let { omdbClient.getImdbRating(it) }
        val metadata = details.toMetadata().copy(directorPersonId = directorPersonId, imdbRating = imdbRating)
        val mediaItem = details.imdbId?.let { episodeImdbId ->
            mediaItemRepository.findOrCreate(type = EPISODE, imdbId = episodeImdbId, title = details.name, imdbRating = imdbRating)
        }
        return episodeRepository.updateTmdbMetadata(episodeId, metadata, mediaItem?.id)
    }

    /** Same best-effort IMDB-id-via-TMDB-person-lookup pattern as [MovieService.resolveDirectorPersonId]. */
    private suspend fun resolveDirectorPersonId(directorName: String?, directorTmdbId: Int?): Uuid? {
        if (directorName == null) return null
        val directorImdbId = directorTmdbId?.let { runCatching { tmdbClient.getPersonExternalIds(it).imdbId }.getOrNull() }
        return personRepository.findOrCreate(directorName, directorTmdbId?.toString(), directorImdbId).id
    }

    fun assignToMeeting(episodeId: Uuid, actingMemberId: Uuid, meetingId: Uuid): EpisodeRow {
        episodeRepository.findById(episodeId) ?: throw NotFoundException("Episode not found")
        val clubId = requireMeeting(meetingId).clubId
        clubService.requireMembership(clubId, actingMemberId)

        if (episodeRepository.listByMeeting(meetingId).any { it.id == episodeId })
            throw BadRequestException("This episode has already been added to this meeting")

        episodeRepository.assignToMeeting(episodeId, meetingId)
        auditLogService.record(
            clubId = clubId,
            entityType = MEETING_EPISODE,
            entityId = episodeId,
            field = "created",
            changedBy = actingMemberId,
            newValue = mapOf("meetingId" to meetingId.toString()),
        )
        return episodeRepository.findById(episodeId)!!
    }

    fun unassignFromMeeting(episodeId: Uuid, actingMemberId: Uuid, meetingId: Uuid): EpisodeRow {
        episodeRepository.findById(episodeId) ?: throw NotFoundException("Episode not found")
        val clubId = requireMeeting(meetingId).clubId
        clubService.requireMembership(clubId, actingMemberId)
        episodeRepository.unassignFromMeeting(episodeId, meetingId)
        auditLogService.record(
            clubId = clubId,
            entityType = MEETING_EPISODE,
            entityId = episodeId,
            field = "deleted",
            changedBy = actingMemberId,
            oldValue = mapOf("meetingId" to meetingId.toString()),
        )
        return episodeRepository.findById(episodeId)!!
    }

    fun listEpisodes(seasonId: Uuid): List<EpisodeRow> {
        season(seasonId)
        return episodeRepository.listBySeason(seasonId)
    }

    fun listEpisodesForMeeting(meetingId: Uuid, viewerMemberId: Uuid?): List<EpisodeRow> {
        clubService.readScope(requireMeeting(meetingId).clubId, viewerMemberId)
        return episodeRepository.listByMeeting(meetingId)
    }

    fun searchEpisodes(clubId: Uuid, actingMemberId: Uuid, query: String): List<EpisodeSearchRow> {
        clubService.requireMembership(clubId, actingMemberId)
        if (query.isBlank()) return emptyList()
        return episodeRepository.searchByClub(clubId, query.trim())
    }

    /** One suggestion per series the club follows -- its earliest unscheduled episode ([EpisodeRepository.findNextUnscheduled]).
     * A series with nothing left to suggest is silently skipped, not an error. Also skips a no-longer-running
     * series (TMDB `status` "Ended"/"Canceled") unless the club is actively watchlisting it; an unrefreshed series
     * with no `status` yet is treated as still running. */
    fun listNextSuggestions(clubId: Uuid, actingMemberId: Uuid): List<EpisodeSearchRow> {
        clubService.requireMembership(clubId, actingMemberId)
        return seriesRepository.listByClub(clubId).mapNotNull { series ->
            if (series.status in ENDED_STATUSES && !watchlistRepository.existsByClubAndMediaItemImdbId(clubId, series.imdbId))
                return@mapNotNull null

            val next = episodeRepository.findNextUnscheduled(clubId, series.globalSeriesId) ?: return@mapNotNull null
            val season = seasonRepository.findById(next.seasonId) ?: return@mapNotNull null
            EpisodeSearchRow(
                episode = next,
                seasonNumber = season.number,
                series = EpisodeSearchSeriesTitle(
                    originalTitle = series.originalTitle,
                    originalLanguage = series.originalLanguage,
                    translations = series.translations,
                    customTitle = series.customTitle,
                    displayTitlePreference = series.displayTitlePreference,
                    displayLanguageCode = series.displayLanguageCode,
                ),
            )
        }
    }

    fun rate(
        episodeId: Uuid,
        actingMemberId: Uuid,
        qualityOptionId: Uuid? = null,
        sentimentOptionId: Uuid? = null,
        comment: String? = null,
    ): EpisodeReviewRow {
        val clubId = requireEpisodeClub(episodeId, actingMemberId)
        if (qualityOptionId != null) clubService.validateRatingOption(clubId, qualityOptionId, QUALITY)
        if (sentimentOptionId != null) clubService.validateRatingOption(clubId, sentimentOptionId, SENTIMENT)
        val previous = episodeRepository.findReview(episodeId, actingMemberId)
        val updated = episodeRepository.upsertReview(episodeId, actingMemberId, qualityOptionId, sentimentOptionId, comment)
        logReviewChanges(clubId, episodeId, actingMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Sets only the quality rating, leaving sentiment/comment untouched -- see [EpisodeRepository.updateReviewQuality]
     * for why this is safe against a concurrent [rateSentiment] call. [targetMemberId] isn't restricted to the
     * acting member, same posture as [MovieService.rateQuality]; [rate] has no such parameter, keeping comments self-only. */
    fun rateQuality(
        episodeId: Uuid,
        actingMemberId: Uuid,
        qualityOptionId: Uuid?,
        targetMemberId: Uuid = actingMemberId,
    ): EpisodeReviewRow {
        val clubId = requireEpisodeClub(episodeId, actingMemberId)
        if (targetMemberId != actingMemberId) clubService.requireMembership(clubId, targetMemberId)
        if (qualityOptionId != null) clubService.validateRatingOption(clubId, qualityOptionId, QUALITY)
        val previous = episodeRepository.findReview(episodeId, targetMemberId)
        val updated = episodeRepository.updateReviewQuality(episodeId, targetMemberId, qualityOptionId)
        logReviewChanges(clubId, episodeId, targetMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Same as [rateQuality], for the sentiment rating instead. */
    fun rateSentiment(
        episodeId: Uuid,
        actingMemberId: Uuid,
        sentimentOptionId: Uuid?,
        targetMemberId: Uuid = actingMemberId,
    ): EpisodeReviewRow {
        val clubId = requireEpisodeClub(episodeId, actingMemberId)
        if (targetMemberId != actingMemberId) clubService.requireMembership(clubId, targetMemberId)
        if (sentimentOptionId != null) clubService.validateRatingOption(clubId, sentimentOptionId, SENTIMENT)
        val previous = episodeRepository.findReview(episodeId, targetMemberId)
        val updated = episodeRepository.updateReviewSentiment(episodeId, targetMemberId, sentimentOptionId)
        logReviewChanges(clubId, episodeId, targetMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Logs one history row per review field that actually changed -- see [MovieService.logReviewChanges]. */
    private fun logReviewChanges(
        clubId: Uuid,
        episodeId: Uuid,
        subjectMemberId: Uuid,
        changedBy: Uuid,
        previous: EpisodeReviewRow?,
        updated: EpisodeReviewRow,
    ) {
        if (previous?.qualityOptionId != updated.qualityOptionId) {
            auditLogService.record(
                clubId = clubId,
                entityType = EPISODE_REVIEW,
                entityId = episodeId,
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
                entityType = EPISODE_REVIEW,
                entityId = episodeId,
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
                entityType = EPISODE_REVIEW,
                entityId = episodeId,
                field = "comment",
                changedBy = changedBy,
                subjectMemberId = subjectMemberId,
                oldValue = mapOf("value" to previous?.comment),
                newValue = mapOf("value" to updated.comment),
            )
        }
    }

    /** The acting member's own review, in the [clubId] context -- an all-null placeholder, never a 404, when they
     * haven't rated yet. */
    fun findReview(episodeId: Uuid, clubId: Uuid, actingMemberId: Uuid): EpisodeReviewRow {
        episodeRepository.findById(episodeId) ?: throw NotFoundException("Episode not found")
        clubService.readScope(clubId, actingMemberId)
        return episodeRepository.findReview(episodeId, actingMemberId) ?: EpisodeReviewRow(episodeId, actingMemberId)
    }

    private fun requireEpisodeClub(episodeId: Uuid, actingMemberId: Uuid): Uuid {
        val episode = episodeRepository.findById(episodeId) ?: throw NotFoundException("Episode not found")
        return requireClubSeriesForMember(season(episode.seasonId).seriesId, actingMemberId).clubId
    }

    private fun season(seasonId: Uuid): SeasonRow =
        seasonRepository.findById(seasonId) ?: throw NotFoundException("Season not found")

    private fun requireMeeting(meetingId: Uuid) =
        meetingRepository.findById(meetingId) ?: throw NotFoundException("Meeting not found")

    /** Season has no club of its own -- access is derived from the acting member's own club pick of the series. */
    private fun requireClubSeriesForSeason(seasonId: Uuid, actingMemberId: Uuid): SeriesRow =
        requireClubSeriesForMember(season(seasonId).seriesId, actingMemberId)

    private fun requireClubSeriesForMember(globalSeriesId: Uuid, actingMemberId: Uuid): SeriesRow =
        seriesRepository.findClubSeriesForMember(globalSeriesId, actingMemberId)
            ?: throw ForbiddenException("Not a member of a club following this series")
}
