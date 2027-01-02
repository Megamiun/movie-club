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
    /** TMDB enrichment is best-effort here. [meetingId], if given, is assigned right away. */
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

    /** Explicit refresh. Unlike [addEpisode], a TMDB miss throws. */
    suspend fun refreshMetadata(episodeId: Uuid, actingMemberId: Uuid): EpisodeRow {
        val episode = episodeRepository.findById(episodeId) ?: throw NotFoundException("Episode not found")
        requireClubSeriesForMember(season(episode.seasonId).seriesId, actingMemberId)
        return refreshCatalogMetadata(episodeId)
    }

    /** Refresh without the club check, for the consolidated endpoint and the nightly sweep. */
    suspend fun refreshCatalogMetadata(episodeId: Uuid): EpisodeRow {
        val episode = episodeRepository.findById(episodeId) ?: throw NotFoundException("Episode not found")
        val season = season(episode.seasonId)
        val series = seriesRepository.findGlobalCatalogById(season.seriesId)
            ?: throw NotFoundException("Series not found")
        val tmdbId = series.tmdbId?.toIntOrNull()
            ?: throw BadRequestException("Series has not been matched to TMDB yet")

        // Once imdb_id is known, use TMDB's own numbering. The stored number may be OMDb's.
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
        logAssignment(episodeId, actingMemberId, meetingId, clubId)
        return episodeRepository.findById(episodeId)!!
    }

    /** [schedule] for a single meeting. Returns everything in it afterwards. */
    fun addToMeeting(
        episodeIds: List<Uuid>,
        actingMemberId: Uuid,
        meetingId: Uuid,
        chosenById: Uuid = actingMemberId,
    ): List<EpisodeRow> {
        schedule(requireMeeting(meetingId).clubId, actingMemberId, mapOf(meetingId to episodeIds), chosenById)
        return episodeRepository.listByMeeting(meetingId)
    }

    /**
     * Adds episodes to several meetings at once, skipping those already there. Nothing is added if anything is invalid.
     * The club starts following any series it didn't yet.
     */
    fun schedule(
        clubId: Uuid,
        actingMemberId: Uuid,
        episodeIdsByMeeting: Map<Uuid, List<Uuid>>,
        chosenById: Uuid = actingMemberId,
    ) {
        clubService.requireMembership(clubId, actingMemberId)
        clubService.requireMembership(clubId, chosenById)
        val episodeIds = episodeIdsByMeeting.values.flatten().distinct()
        if (episodeIds.isEmpty()) throw BadRequestException("Pick at least one episode")

        val clubMeetingIds = meetingRepository.listByClub(clubId).map { it.id }.toSet()
        if (!clubMeetingIds.containsAll(episodeIdsByMeeting.keys)) throw NotFoundException("Meeting not found")
        val episodes = episodeRepository.findByIds(episodeIds)
        if (episodes.size != episodeIds.size) throw NotFoundException("Episode not found")

        episodes.map { it.seasonId }.distinct()
            .map { season(it).seriesId }.distinct()
            .forEach { seriesRepository.follow(clubId, chosenById, it) }

        episodeRepository.assignToMeetings(episodeIdsByMeeting).forEach { (meetingId, addedIds) ->
            addedIds.forEach { logAssignment(it, actingMemberId, meetingId, clubId) }
        }
    }

    private fun logAssignment(episodeId: Uuid, actingMemberId: Uuid, meetingId: Uuid, clubId: Uuid) {
        auditLogService.record(
            clubId = clubId,
            entityType = MEETING_EPISODE,
            entityId = episodeId,
            field = "created",
            changedBy = actingMemberId,
            newValue = mapOf("meetingId" to meetingId.toString()),
        )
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

    /** Specials count too. */
    fun hasUnscheduledEpisodes(clubId: Uuid, globalSeriesId: Uuid): Boolean =
        episodeRepository.findNextUnscheduled(clubId, globalSeriesId) != null

    fun listUnderwaySeriesIds(clubId: Uuid, actingMemberId: Uuid): List<Uuid> {
        clubService.requireMembership(clubId, actingMemberId)
        return episodeRepository.listUnderwaySeriesIds(clubId)
    }

    /** One suggestion per followed series: its earliest unscheduled episode. Skips ended series. */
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

    /** Sets only the quality rating, leaving sentiment and comment untouched. */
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

    /** The acting member's own review, or an all-null placeholder when unrated. */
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
