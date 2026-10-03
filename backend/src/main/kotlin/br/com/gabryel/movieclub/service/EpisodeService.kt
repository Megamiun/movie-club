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
    /** Unlike [br.com.gabryel.movieclub.service.MovieService.addMovie]/`SeriesService.addSeries`, TMDB enrichment
     * here is always best-effort: an episode has no id of its own to look up by, only the parent series' `tmdbId`
     * (which may not exist yet if the series hasn't been matched), so a lookup failure never blocks creation.
     * [meetingId], if given, is assigned via [EpisodeRepository.assignToMeeting] right away -- a convenience for
     * the common "add and schedule in one step" case (e.g. CSV import). */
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

    /** Manual/explicit refresh -- unlike [addEpisode]'s best-effort enrichment, this throws when the series has no
     * `tmdbId` yet or TMDB has no matching episode, so callers who explicitly ask for a refresh learn why it failed.
     * Just the club-membership access check; the actual fetch-and-persist logic lives in [refreshCatalogMetadata],
     * shared with callers that have no club member to check against. */
    suspend fun refreshMetadata(episodeId: Uuid, actingMemberId: Uuid): EpisodeRow {
        val episode = episodeRepository.findById(episodeId) ?: throw NotFoundException("Episode not found")
        requireClubSeriesForMember(season(episode.seasonId).seriesId, actingMemberId)
        return refreshCatalogMetadata(episodeId)
    }

    /** Same fetch as [refreshMetadata], minus the club-membership check -- used by `MediaItemService`'s
     * consolidated refresh endpoint and the nightly metadata-refresh job (`MetadataRefreshJob`), neither of which
     * has an acting club member to check against (see [br.com.gabryel.movieclub.db.repositories.dto.MediaItemRow]/
     * a stale-catalog scan, neither scoped to one club). Resolves the parent series by its *global* id
     * ([SeriesRepository.findGlobalCatalogById]) instead of through a club pick, for the same reason. Also links
     * the episode's own MediaItem (Movie/Series always have, Episode never did until now -- see CLAUDE.md's
     * MediaItem section) once TMDB resolves an `imdb_id` for it; before that, there's nothing to key a MediaItem
     * on, so linking stays skipped exactly like [addEpisode]'s existing best-effort enrichment already tolerates. */
    suspend fun refreshCatalogMetadata(episodeId: Uuid): EpisodeRow {
        val episode = episodeRepository.findById(episodeId) ?: throw NotFoundException("Episode not found")
        val season = season(episode.seasonId)
        val series = seriesRepository.findGlobalCatalogById(season.seriesId)
            ?: throw NotFoundException("Series not found")
        val tmdbId = series.tmdbId?.toIntOrNull()
            ?: throw BadRequestException("Series has not been matched to TMDB yet")

        // episode.number can be OMDb's corrected number rather than TMDB's own (see
        // SeriesService.importSeasonsAndEpisodes) -- once the episode's own imdb_id is known, resolve TMDB's own
        // (season, episode) location for it directly instead of trusting the stored number as a TMDB path segment,
        // since the two numbering schemes can disagree for the same episode. Before the imdb_id is known yet (a
        // fresh episode OMDb had no data for), season.number/episode.number is still the only thing to go on --
        // same as before this existed, and correct for the common case where TMDB's own numbering was used as-is.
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

    /** Same best-effort IMDB-id-via-TMDB-person-lookup pattern as
     * [br.com.gabryel.movieclub.service.MovieService.resolveDirectorPersonId]. */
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

    fun listEpisodes(seasonId: Uuid, actingMemberId: Uuid): List<EpisodeRow> {
        requireClubSeriesForSeason(seasonId, actingMemberId)
        return episodeRepository.listBySeason(seasonId)
    }

    fun listEpisodesForMeeting(meetingId: Uuid, actingMemberId: Uuid): List<EpisodeRow> {
        clubService.requireMembership(requireMeeting(meetingId).clubId, actingMemberId)
        return episodeRepository.listByMeeting(meetingId)
    }

    fun searchEpisodes(clubId: Uuid, actingMemberId: Uuid, query: String): List<EpisodeSearchRow> {
        clubService.requireMembership(clubId, actingMemberId)
        if (query.isBlank()) return emptyList()
        return episodeRepository.searchByClub(clubId, query.trim())
    }

    /** One suggestion per series the club follows -- the earliest episode of that series it hasn't scheduled to
     * any meeting yet (see [EpisodeRepository.findNextUnscheduled]). Series with nothing left to suggest (every
     * known episode already scheduled, or none imported yet) are silently skipped rather than erroring, since this
     * is a convenience prompt, not something the caller picks a series for up front.
     *
     * Also skips a series that's no longer running (TMDB `status` "Ended"/"Canceled") unless the club is actively
     * watchlisting it -- an ended show with nothing new coming isn't worth nudging towards continuing, but a club
     * that's deliberately queued it up to catch up on clearly still wants the suggestion. A series with no `status`
     * yet (not refreshed since this field was added) is treated as still running rather than filtered out, since
     * "unknown" shouldn't silently hide an otherwise-valid suggestion. */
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

    /** Sets only the quality rating, leaving sentiment/comment untouched -- see
     * [EpisodeRepository.updateReviewQuality] for why this is safe against a concurrent [rateSentiment] call on
     * the same review, unlike [rate], which always overwrites all three fields together. [targetMemberId]
     * (defaults to [actingMemberId]) is deliberately not restricted to the acting member -- same "any club member
     * may correct any other member's quality/sentiment pick" posture as [MovieService.rateQuality]. [rate]
     * (comment-inclusive) is *not* given the same parameter -- that's what keeps comments self-only. */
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

    /** Logs one history row per review field that actually changed -- see
     * [br.com.gabryel.movieclub.service.MovieService.logReviewChanges]'s doc for the full rationale (best-effort
     * read-before-write purely for history, atomicity of the actual write is untouched). */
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

    /** The acting member's own review -- an all-null placeholder (never a 404/absent response) when they haven't
     * rated yet, so the frontend can always render a review-shaped object and pre-fill its rating form. */
    fun findReview(episodeId: Uuid, actingMemberId: Uuid): EpisodeReviewRow {
        requireEpisodeClub(episodeId, actingMemberId)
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

    /** Season has no club of its own -- it's shared across every club following the series -- so access is derived
     * by finding the acting member's own club's pick of the parent series. */
    private fun requireClubSeriesForSeason(seasonId: Uuid, actingMemberId: Uuid): SeriesRow =
        requireClubSeriesForMember(season(seasonId).seriesId, actingMemberId)

    private fun requireClubSeriesForMember(globalSeriesId: Uuid, actingMemberId: Uuid): SeriesRow =
        seriesRepository.findClubSeriesForMember(globalSeriesId, actingMemberId)
            ?: throw ForbiddenException("Not a member of a club following this series")
}
