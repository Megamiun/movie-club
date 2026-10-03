package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.DisplayTitlePreference
import br.com.gabryel.movieclub.db.DisplayTitlePreference.CUSTOM
import br.com.gabryel.movieclub.db.DisplayTitlePreference.LANGUAGE
import br.com.gabryel.movieclub.db.EntityType.MEETING_MOVIE
import br.com.gabryel.movieclub.db.EntityType.MOVIE_REVIEW
import br.com.gabryel.movieclub.db.MediaItemType.MOVIE
import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.RatingScaleType.SENTIMENT
import br.com.gabryel.movieclub.db.repositories.MediaItemRepository
import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.MovieRepository
import br.com.gabryel.movieclub.db.repositories.PersonRepository
import br.com.gabryel.movieclub.db.repositories.dto.MediaItemRow
import br.com.gabryel.movieclub.db.repositories.dto.MeetingRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.TmdbMovieMetadata
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.exception.NotFoundException
import br.com.gabryel.movieclub.service.omdb.OmdbClient
import br.com.gabryel.movieclub.service.tmdb.TmdbClient
import br.com.gabryel.movieclub.service.tmdb.TmdbMovieDetails
import br.com.gabryel.movieclub.service.tmdb.TmdbMovieSearchItem
import br.com.gabryel.movieclub.service.tmdb.parseImdbId
import br.com.gabryel.movieclub.service.tmdb.toTmdbPosterUrl
import java.math.BigDecimal
import kotlin.uuid.Uuid

class MovieService(
    private val movieRepository: MovieRepository,
    private val meetingRepository: MeetingRepository,
    private val clubService: ClubService,
    private val mediaItemRepository: MediaItemRepository,
    private val tmdbClient: TmdbClient,
    private val omdbClient: OmdbClient,
    private val personRepository: PersonRepository,
    private val auditLogService: AuditLogService,
) {
    suspend fun searchMovies(query: String): List<TmdbMovieSearchItem> {
        if (query.isBlank()) return emptyList()
        return tmdbClient.searchMovies(query.trim())
    }

    suspend fun addMovie(
        meetingId: Uuid,
        actingMemberId: Uuid,
        imdbUrlOrId: String,
        watchLink: String? = null,
    ): MovieRow {
        val meeting = requireMeetingAccess(meetingId, actingMemberId)
        val imdbId = parseImdbId(imdbUrlOrId)

        val summary = tmdbClient.findByImdbId(imdbId)
            ?: throw BadRequestException("Could not find TMDB metadata for $imdbId")

        return createFromTmdb(meeting, actingMemberId, summary.id, watchLink)
    }

    suspend fun addMovieByTmdbId(
        meetingId: Uuid,
        actingMemberId: Uuid,
        tmdbId: Int,
        watchLink: String? = null,
    ): MovieRow {
        val meeting = requireMeetingAccess(meetingId, actingMemberId)
        return createFromTmdb(meeting, actingMemberId, tmdbId, watchLink)
    }

    private suspend fun createFromTmdb(meeting: MeetingRow, actingMemberId: Uuid, tmdbId: Int, watchLink: String?): MovieRow {
        val details = tmdbClient.getMovieDetails(tmdbId)
        val imdbId = details.externalIds?.imdbId
            ?: throw BadRequestException("TMDB movie $tmdbId has no linked IMDB id")

        if (movieRepository.findByMeetingAndImdbId(meeting.id, imdbId) != null)
            throw BadRequestException("This movie has already been added to this meeting")

        val imdbRating = omdbClient.getImdbRating(imdbId)
        val directorPersonId = resolveDirectorPersonId(details.director, details.directorTmdbId)
        val metadata = details.toMetadata(tmdbId).copy(imdbRating = imdbRating, directorPersonId = directorPersonId)
        val mediaItem = linkMediaItem(details, tmdbId, imdbId, metadata, imdbRating)
        val movie = movieRepository.create(meeting.id, actingMemberId, imdbId, metadata, mediaItem.id, watchLink)
        auditLogService.record(
            clubId = meeting.clubId,
            entityType = MEETING_MOVIE,
            entityId = movie.id,
            field = "created",
            changedBy = actingMemberId,
            subjectMemberId = actingMemberId,
            newValue = mapOf("meetingId" to meeting.id.toString(), "imdbId" to imdbId),
        )
        return movie
    }

    /** Ensures a MediaItem *and* the shared Movie catalog row exist for [tmdbId], without picking it to any
     * meeting -- used when adding straight to a Watchlist (`WatchlistService.fetchMovieMediaItem`), so
     * `resolveTitle`'s language-preference logic (frontend `utils/title.ts`) has real
     * `originalLanguage`/`translations` to work with. Without this, a movie that had never been picked to a
     * meeting had no catalog row at all (see [MovieRepository.findOrCreateCatalogEntry]'s comment), so the club's
     * language rules were silently never applied to it on the Watchlist. */
    suspend fun findOrCreateCatalogMediaItem(tmdbId: Int): MediaItemRow {
        val details = tmdbClient.getMovieDetails(tmdbId)
        val imdbId = details.externalIds?.imdbId
            ?: throw BadRequestException("TMDB movie $tmdbId has no linked IMDB id")

        val imdbRating = omdbClient.getImdbRating(imdbId)
        val directorPersonId = resolveDirectorPersonId(details.director, details.directorTmdbId)
        val metadata = details.toMetadata(tmdbId).copy(imdbRating = imdbRating, directorPersonId = directorPersonId)
        val mediaItem = linkMediaItem(details, tmdbId, imdbId, metadata, imdbRating)
        movieRepository.findOrCreateCatalogEntry(imdbId, metadata, mediaItem.id)
        return mediaItem
    }

    /** Same as [findOrCreateCatalogMediaItem], for a caller that only has [imdbId] and possibly-null [knownTmdbId]
     * (a `RefreshCandidateRow`/a MediaItem's own cached field, either of which can predate this app tracking a
     * `tmdbId` reliably) -- resolves one via TMDB search first when it's missing, the same fallback
     * [addMovie]/[refreshMetadata] already use. Used by `MediaItemService`'s consolidated refresh endpoint and the
     * nightly metadata-refresh job (`MetadataRefreshJob`). */
    suspend fun refreshByImdbId(imdbId: String, knownTmdbId: String? = null): MediaItemRow {
        val tmdbId = knownTmdbId?.toIntOrNull()
            ?: tmdbClient.findByImdbId(imdbId)?.id
            ?: throw BadRequestException("Could not find TMDB metadata for $imdbId")
        return findOrCreateCatalogMediaItem(tmdbId)
    }

    suspend fun refreshMetadata(movieId: Uuid, actingMemberId: Uuid): MovieRow {
        val movie = requireMovieAccess(movieId, actingMemberId)
        val summary = tmdbClient.findByImdbId(movie.imdbId)
            ?: throw BadRequestException("Could not find TMDB metadata for ${movie.imdbId}")

        val details = tmdbClient.getMovieDetails(summary.id)
        val imdbRating = omdbClient.getImdbRating(movie.imdbId)
        val directorPersonId = resolveDirectorPersonId(details.director, details.directorTmdbId)
        val metadata = details.toMetadata(summary.id).copy(imdbRating = imdbRating, directorPersonId = directorPersonId)
        val mediaItem = linkMediaItem(details, summary.id, movie.imdbId, metadata, imdbRating)

        return movieRepository.updateTmdbMetadata(movieId, metadata, mediaItem.id)
    }

    /** Resolves (find-or-creating) the [br.com.gabryel.movieclub.db.repositories.dto.PersonRow] for the credited
     * director, keyed primarily on [directorTmdbId] (always known from `credits`) since the IMDB id lookup below
     * is itself best-effort -- like [OmdbClient.getImdbRating], a person lookup failing (rate limit, no linked
     * IMDB page, etc.) should never block adding/refreshing the movie itself. */
    private suspend fun resolveDirectorPersonId(directorName: String?, directorTmdbId: Int?): Uuid? {
        if (directorName == null) return null
        val directorImdbId = directorTmdbId?.let { runCatching { tmdbClient.getPersonExternalIds(it).imdbId }.getOrNull() }
        return personRepository.findOrCreate(directorName, directorTmdbId?.toString(), directorImdbId).id
    }

    private fun linkMediaItem(
        details: TmdbMovieDetails,
        tmdbId: Int,
        imdbId: String,
        metadata: TmdbMovieMetadata,
        imdbRating: BigDecimal?,
    ): MediaItemRow = mediaItemRepository.findOrCreate(
        type = MOVIE,
        imdbId = imdbId,
        title = details.originalTitle,
        tmdbId = tmdbId.toString(),
        year = details.year,
        posterUrl = details.posterPath?.toTmdbPosterUrl(),
        imdbRating = imdbRating,
    )

    fun listMovies(meetingId: Uuid, actingMemberId: Uuid): List<MovieRow> {
        requireMeetingAccess(meetingId, actingMemberId)
        return movieRepository.listByMeeting(meetingId)
    }

    fun getMovie(movieId: Uuid, actingMemberId: Uuid): MovieRow = requireMovieAccess(movieId, actingMemberId)

    fun updateDisplayTitle(
        movieId: Uuid,
        actingMemberId: Uuid,
        customTitle: String? = null,
        preference: DisplayTitlePreference,
        languageCode: String? = null,
    ): MovieRow {
        requireMovieAccess(movieId, actingMemberId)
        if (preference == CUSTOM && customTitle.isNullOrBlank())
            throw BadRequestException("customTitle is required when preference is CUSTOM")
        if (preference == LANGUAGE && languageCode.isNullOrBlank())
            throw BadRequestException("languageCode is required when preference is LANGUAGE")

        return movieRepository.updateDisplayTitle(movieId, customTitle, preference, languageCode)
    }

    fun updateWatchLink(movieId: Uuid, actingMemberId: Uuid, watchLink: String? = null): MovieRow {
        requireMovieAccess(movieId, actingMemberId)
        return movieRepository.updateWatchLink(movieId, watchLink)
    }

    /** Repoints the same pick row at a different meeting -- unlike delete-then-re-add, this keeps the pick's id,
     * reviews, custom title, and watch link intact (the same primitive [MeetingService.mergeMeetings] uses for
     * every movie at once). Both meetings must belong to the same club, and the movie can't already be picked
     * there (same duplicate rule as adding it fresh). */
    fun moveToMeeting(movieId: Uuid, actingMemberId: Uuid, newMeetingId: Uuid): MovieRow {
        val movie = requireMovieAccess(movieId, actingMemberId)
        val newMeeting = requireMeetingAccess(newMeetingId, actingMemberId)
        val oldMeeting = meetingRepository.findById(movie.meetingId) ?: throw NotFoundException("Meeting not found")

        if (oldMeeting.clubId != newMeeting.clubId)
            throw BadRequestException("Meetings must belong to the same club")
        if (movieRepository.findByMeetingAndImdbId(newMeetingId, movie.imdbId) != null)
            throw BadRequestException("This movie has already been added to this meeting")

        val updated = movieRepository.updateMeeting(movieId, newMeetingId)
        auditLogService.record(
            clubId = newMeeting.clubId,
            entityType = MEETING_MOVIE,
            entityId = movieId,
            field = "meetingId",
            changedBy = actingMemberId,
            subjectMemberId = movie.chosenById,
            oldValue = mapOf("meetingId" to oldMeeting.id.toString()),
            newValue = mapOf("meetingId" to newMeetingId.toString()),
        )
        return updated
    }

    fun deleteMovie(movieId: Uuid, actingMemberId: Uuid) {
        val movie = requireMovieAccess(movieId, actingMemberId)
        val meeting = requireMeetingAccess(movie.meetingId, actingMemberId)
        movieRepository.delete(movieId)
        auditLogService.record(
            clubId = meeting.clubId,
            entityType = MEETING_MOVIE,
            entityId = movieId,
            field = "deleted",
            changedBy = actingMemberId,
            subjectMemberId = movie.chosenById,
            oldValue = mapOf("meetingId" to movie.meetingId.toString(), "imdbId" to movie.imdbId),
        )
    }

    fun rate(
        movieId: Uuid,
        actingMemberId: Uuid,
        qualityOptionId: Uuid? = null,
        sentimentOptionId: Uuid? = null,
        comment: String? = null,
    ): MovieReviewRow {
        val (clubId, globalMovieId) = requireMovieClub(movieId, actingMemberId)

        if (qualityOptionId != null) clubService.validateRatingOption(clubId, qualityOptionId, QUALITY)
        if (sentimentOptionId != null) clubService.validateRatingOption(clubId, sentimentOptionId, SENTIMENT)

        val previous = movieRepository.findReview(globalMovieId, actingMemberId)
        val updated = movieRepository.upsertReview(globalMovieId, actingMemberId, qualityOptionId, sentimentOptionId, comment)
        logReviewChanges(clubId, globalMovieId, actingMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Sets only the quality rating, leaving sentiment/comment untouched -- see
     * [MovieRepository.updateReviewQuality] for why this is safe against a concurrent [rateSentiment] call on the
     * same review, unlike [rate], which always overwrites all three fields together. [targetMemberId] (defaults
     * to [actingMemberId]) is deliberately not restricted to the acting member -- any club member may correct any
     * other member's quality/sentiment pick, the same "not owner-restricted" posture [WatchlistService.addEntry]
     * already documents for its own [targetMemberId]. [rate] (comment-inclusive) is *not* given the same
     * parameter -- that's what keeps comments self-only without a separate guard. */
    fun rateQuality(movieId: Uuid, actingMemberId: Uuid, qualityOptionId: Uuid?, targetMemberId: Uuid = actingMemberId): MovieReviewRow {
        val (clubId, globalMovieId) = requireMovieClub(movieId, actingMemberId)
        if (targetMemberId != actingMemberId) clubService.requireMembership(clubId, targetMemberId)
        if (qualityOptionId != null) clubService.validateRatingOption(clubId, qualityOptionId, QUALITY)
        val previous = movieRepository.findReview(globalMovieId, targetMemberId)
        val updated = movieRepository.updateReviewQuality(globalMovieId, targetMemberId, qualityOptionId)
        logReviewChanges(clubId, globalMovieId, targetMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Same as [rateQuality], for the sentiment rating instead. */
    fun rateSentiment(
        movieId: Uuid,
        actingMemberId: Uuid,
        sentimentOptionId: Uuid?,
        targetMemberId: Uuid = actingMemberId,
    ): MovieReviewRow {
        val (clubId, globalMovieId) = requireMovieClub(movieId, actingMemberId)
        if (targetMemberId != actingMemberId) clubService.requireMembership(clubId, targetMemberId)
        if (sentimentOptionId != null) clubService.validateRatingOption(clubId, sentimentOptionId, SENTIMENT)
        val previous = movieRepository.findReview(globalMovieId, targetMemberId)
        val updated = movieRepository.updateReviewSentiment(globalMovieId, targetMemberId, sentimentOptionId)
        logReviewChanges(clubId, globalMovieId, targetMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Logs one history row per review field that actually changed (quality/sentiment/comment), comparing
     * [previous] (read just before the write -- best-effort for history purposes only; the write itself stays
     * atomic via [MovieRepository.updateReviewQuality]/[updateReviewSentiment], this read never gates it) against
     * [updated]. [subjectMemberId] is whose review this is (the `rateQuality`/`rateSentiment` target, which can
     * differ from [changedBy] now that any club member may correct another's rating); for [rate] they're the same. */
    private fun logReviewChanges(
        clubId: Uuid,
        globalMovieId: Uuid,
        subjectMemberId: Uuid,
        changedBy: Uuid,
        previous: MovieReviewRow?,
        updated: MovieReviewRow,
    ) {
        if (previous?.qualityOptionId != updated.qualityOptionId) {
            auditLogService.record(
                clubId = clubId,
                entityType = MOVIE_REVIEW,
                entityId = globalMovieId,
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
                entityType = MOVIE_REVIEW,
                entityId = globalMovieId,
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
                entityType = MOVIE_REVIEW,
                entityId = globalMovieId,
                field = "comment",
                changedBy = changedBy,
                subjectMemberId = subjectMemberId,
                oldValue = mapOf("value" to previous?.comment),
                newValue = mapOf("value" to updated.comment),
            )
        }
    }

    /** Resolves both the pick's club (for rating-option validation/target-membership checks) and its *global*
     * movie id (what reviews actually key off -- see [MovieRow.globalMovieId]) in one access check. */
    private fun requireMovieClub(movieId: Uuid, actingMemberId: Uuid): Pair<Uuid, Uuid> {
        val movie = requireMovieAccess(movieId, actingMemberId)
        val meeting = meetingRepository.findById(movie.meetingId) ?: throw NotFoundException("Meeting not found")
        return meeting.clubId to movie.globalMovieId
    }

    fun listReviews(movieId: Uuid, actingMemberId: Uuid): List<MovieReviewRow> {
        val movie = requireMovieAccess(movieId, actingMemberId)
        return movieRepository.listReviews(movie.globalMovieId)
    }

    private fun requireMeetingAccess(meetingId: Uuid, actingMemberId: Uuid): MeetingRow {
        val meeting = meetingRepository.findById(meetingId) ?: throw NotFoundException("Meeting not found")
        clubService.requireMembership(meeting.clubId, actingMemberId)
        return meeting
    }

    private fun requireMovieAccess(movieId: Uuid, actingMemberId: Uuid): MovieRow {
        val movie = movieRepository.findById(movieId) ?: throw NotFoundException("Movie not found")
        requireMeetingAccess(movie.meetingId, actingMemberId)
        return movie
    }
}
