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
import br.com.gabryel.movieclub.db.repositories.dto.SeriesReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesRow
import br.com.gabryel.movieclub.db.repositories.dto.TmdbSeriesMetadata
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.exception.NotFoundException
import br.com.gabryel.movieclub.service.omdb.OmdbClient
import br.com.gabryel.movieclub.service.omdb.OmdbSeasonEpisode
import br.com.gabryel.movieclub.service.tmdb.TmdbClient
import br.com.gabryel.movieclub.service.tmdb.TmdbEpisodeDetails
import br.com.gabryel.movieclub.service.tmdb.TmdbTvDetails
import br.com.gabryel.movieclub.service.tmdb.TmdbTvSearchItem
import br.com.gabryel.movieclub.service.tmdb.parseImdbId
import br.com.gabryel.movieclub.service.tmdb.toTmdbPosterUrl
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
        return tmdbClient.searchTv(query.trim())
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

    /** Populates the full Season/Episode catalog right away (see [importSeasonsAndEpisodes]) so a newly added
     * series shows up with all its seasons/episodes instead of the empty list the old manual-add-per-season flow
     * left behind. Best-effort like [EpisodeService.addEpisode]'s metadata enrichment -- a TMDB hiccup here
     * shouldn't fail the add itself, since [importSeasonsAndEpisodes] is safe to re-run later (e.g. from the
     * series page) to pick up whatever didn't come through. */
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

    /** Ensures a MediaItem *and* the shared Series catalog row exist for [tmdbId], without adding it to any club --
     * used when adding straight to a Watchlist (`WatchlistService.fetchSeriesMediaItem`), same reasoning as
     * [MovieService.findOrCreateCatalogMediaItem]: without a catalog row, `resolveTitle`'s language-preference
     * logic had no `originalLanguage`/`translations` to work with for a series that had never been added to any
     * club, so the club's language rules were silently never applied to it on the Watchlist. Deliberately doesn't
     * call [importSeasonsAndEpisodes] the way [createFromTmdb] does -- a Watchlist entry isn't a followed series
     * yet, just a MediaItem reference, so there's nothing to import seasons/episodes *for*. */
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

    /** Same as [findOrCreateCatalogMediaItem], for a caller that only has [imdbId] and possibly-null [knownTmdbId]
     * -- see [br.com.gabryel.movieclub.service.MovieService.refreshByImdbId]'s doc for the identical reasoning.
     * Used by `MediaItemService`'s consolidated refresh endpoint and the nightly metadata-refresh job
     * (`MetadataRefreshJob`). */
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

    /** Unlike [MovieService.resolveDirectorPersonId]/[EpisodeService.resolveDirectorPersonId], no IMDB id lookup
     * here -- nothing yet reads a creator's IMDB id, so the extra best-effort [TmdbClient.getPersonExternalIds]
     * round trip isn't worth making on every refresh. Deduping on the TMDB person id alone (see
     * [TmdbTvDetails.creatorTmdbId]) still avoids a duplicate [br.com.gabryel.movieclub.db.repositories.dto.PersonRow]
     * per refresh; a later pass can add the IMDB lookup the same way director resolution already does. */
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

    /** Bulk-imports every season/episode TMDB knows about for this series -- unlike [refreshMetadata] (which only
     * touches the series' own top-level fields), this populates the full Season/Episode catalog, including
     * episodes the club never watched. Idempotent: re-running only inserts what's missing (e.g. newly released
     * episodes), never duplicates -- deliberately including a mis-numbered episode already sitting in the DB from
     * before OMDb-sourced numbering existed: this never renumbers an existing row (a stale number needs a manual
     * fix), but it also never creates a second row for the same story under the corrected number either, since
     * title identity is checked *before* number for every candidate -- see the per-episode logic below. Returns
     * the number of Season/Episode rows newly created. */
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
            // OMDb (IMDB) is the numbering source of truth here -- some shows' TMDB entries number episodes by
            // original broadcast order rather than the internationally-known release order (e.g. Cowboy Bebop),
            // which OMDb doesn't share. Matched by title (see matchOmdbEpisodes); a TMDB episode with no confident
            // OMDb match, or no OMDb data for this season at all, falls back to TMDB's own number unchanged.
            val omdbEpisodes = omdbClient.getSeasonEpisodes(series.imdbId, seasonSummary.seasonNumber).orEmpty()
            val omdbMatches = matchOmdbEpisodes(tmdbEpisodes, omdbEpisodes)

            // Snapshotted once, *before* the loop -- not re-queried per episode. Title-identity matching is only
            // ever meaningful against rows that existed before this run (a legacy episode from before OMDb-sourced
            // numbering, possibly sitting under a stale number); two genuinely different episodes created *within*
            // this same run can have deceptively similar titles (e.g. a two-parter -- "Jupiter Jazz (1)" vs "(2)"
            // score 0.5 on episodeTitleSimilarity, "The Real Folk Blues (1)" vs "(2)" scores 0.667, both at or
            // above TITLE_MATCH_THRESHOLD) and must never be compared against each other this way, or the second
            // one silently never gets created at all -- a real bug this shipped with, caught live against Cowboy
            // Bebop's own two-parters. Numbers created so far *this run* are still tracked separately below, since
            // that check exists to prevent an actual (season, number) uniqueness violation, not to detect
            // "already exists" -- matchOmdbEpisodes already guarantees no two TMDB episodes are matched to the
            // same OMDb episode, but an unmatched entry's own TMDB number can still coincide with another entry's
            // freshly-corrected one.
            val episodesInSeason = episodeRepository.listBySeason(season.id)
            val numbersUsedThisRun = mutableSetOf<Int>()

            tmdbEpisodes.forEach episodeEntry@{ episodeEntry ->
                // Title identity always wins over any number: an already-existing row (under whatever number it
                // has -- possibly stale, possibly this episode's own corrected number, possibly neither) is never
                // treated as a different, new episode just because the number computed below doesn't match it.
                val alreadyExists = episodesInSeason.any { existing ->
                    existing.title != null && episodeTitleSimilarity(existing.title, episodeEntry.name) >= TITLE_MATCH_THRESHOLD
                }
                if (alreadyExists) return@episodeEntry

                val omdbMatch = omdbMatches[episodeEntry.episodeNumber]
                val correctedNumber = omdbMatch?.number ?: episodeEntry.episodeNumber

                fun numberTaken(n: Int) = episodesInSeason.any { it.number == n } || n in numbersUsedThisRun

                // The corrected number can coincide with a *different*, already-existing episode in this season
                // (e.g. one OMDb had no match for, still sitting under its own TMDB number) -- (season, number) is
                // a real DB uniqueness constraint, so this episode falls back to its own TMDB number rather than
                // failing the whole import on a collision that belongs to an unrelated episode.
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

    fun listSeries(clubId: Uuid, actingMemberId: Uuid): List<SeriesRow> {
        clubService.requireMembership(clubId, actingMemberId)
        return seriesRepository.listByClub(clubId)
    }

    fun getSeries(seriesId: Uuid, actingMemberId: Uuid): SeriesRow = requireSeriesAccess(seriesId, actingMemberId)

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

    /** Reviews are keyed by the *global* series id (one review per member per series, shared across whichever
     * club they watched it through), not the club-scoped [seriesId] -- see [SeriesRow.globalSeriesId]. */
    fun rate(
        seriesId: Uuid,
        actingMemberId: Uuid,
        qualityOptionId: Uuid? = null,
        sentimentOptionId: Uuid? = null,
        comment: String? = null,
    ): SeriesReviewRow {
        val series = requireSeriesAccess(seriesId, actingMemberId)
        if (qualityOptionId != null) clubService.validateRatingOption(series.clubId, qualityOptionId, QUALITY)
        if (sentimentOptionId != null) clubService.validateRatingOption(series.clubId, sentimentOptionId, SENTIMENT)
        val previous = seriesRepository.findReview(series.globalSeriesId, actingMemberId)
        val updated =
            seriesRepository.upsertReview(series.globalSeriesId, actingMemberId, qualityOptionId, sentimentOptionId, comment)
        logReviewChanges(series.clubId, series.globalSeriesId, actingMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Sets only the quality rating, leaving sentiment/comment untouched -- same atomic-upsert reasoning as
     * [br.com.gabryel.movieclub.service.MovieService.rateQuality]. [targetMemberId] (defaults to
     * [actingMemberId]) is deliberately not restricted to the acting member -- any club member may correct any
     * other member's quality/sentiment pick, same posture as Movie/Episode/Season. [rate] (comment-inclusive) is
     * *not* given the same parameter -- that's what keeps comments self-only. */
    fun rateQuality(seriesId: Uuid, actingMemberId: Uuid, qualityOptionId: Uuid?, targetMemberId: Uuid = actingMemberId): SeriesReviewRow {
        val series = requireSeriesAccess(seriesId, actingMemberId)
        if (targetMemberId != actingMemberId) clubService.requireMembership(series.clubId, targetMemberId)
        if (qualityOptionId != null) clubService.validateRatingOption(series.clubId, qualityOptionId, QUALITY)
        val previous = seriesRepository.findReview(series.globalSeriesId, targetMemberId)
        val updated = seriesRepository.updateReviewQuality(series.globalSeriesId, targetMemberId, qualityOptionId)
        logReviewChanges(series.clubId, series.globalSeriesId, targetMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Same as [rateQuality], for the sentiment rating instead. */
    fun rateSentiment(
        seriesId: Uuid,
        actingMemberId: Uuid,
        sentimentOptionId: Uuid?,
        targetMemberId: Uuid = actingMemberId,
    ): SeriesReviewRow {
        val series = requireSeriesAccess(seriesId, actingMemberId)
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

    fun listReviews(seriesId: Uuid, actingMemberId: Uuid): List<SeriesReviewRow> {
        val series = requireSeriesAccess(seriesId, actingMemberId)
        return seriesRepository.listReviews(series.globalSeriesId)
    }

    /** The acting member's own review -- an all-null placeholder (never a 404/absent response) when they haven't
     * rated yet, so the frontend can always render a review-shaped object and pre-fill its rating form instead of
     * always starting blank (see [rate]'s own doc for why [seriesId] needs resolving to the global series id
     * first). */
    fun findReview(seriesId: Uuid, actingMemberId: Uuid): SeriesReviewRow {
        val series = requireSeriesAccess(seriesId, actingMemberId)
        return seriesRepository.findReview(series.globalSeriesId, actingMemberId)
            ?: SeriesReviewRow(series.globalSeriesId, actingMemberId)
    }

    private fun requireSeriesAccess(seriesId: Uuid, actingMemberId: Uuid): SeriesRow {
        val series = seriesRepository.findById(seriesId)
            ?: throw NotFoundException("Series not found")
        clubService.requireMembership(series.clubId, actingMemberId)
        return series
    }
}

/** Below [TITLE_MATCH_THRESHOLD], two titles are treated as unrelated rather than the same episode described
 * slightly differently -- picked so small formatting drift (e.g. TMDB's "Jupiter Jazz (1)" vs OMDb's "Jupiter
 * Jazz: Part 1", still 0.75 -- see [episodeTitleSimilarity]) matches, while a two-parter's other half (0.4) or a
 * genuinely different episode doesn't. Not private: [br.com.gabryel.movieclub.service.csvimport.ImportService]
 * reuses it for the same by-title fallback against a legacy mis-numbered episode, see there. */
const val TITLE_MATCH_THRESHOLD = 0.5

/** Token-set (Jaccard) similarity in `[0,1]` between two episode titles, insensitive to case/punctuation. Chosen
 * over a character-level distance (e.g. Levenshtein) because the drift actually observed between TMDB and OMDb
 * titles for the same episode is whole inserted/reworded words ("(1)" vs ": Part 1"), which a token-set overlap
 * tolerates naturally without needing a hand-tuned stopword list. */
fun episodeTitleSimilarity(a: String, b: String): Double {
    val left = normalizeEpisodeTitle(a)
    val right = normalizeEpisodeTitle(b)
    if (left.isEmpty() || right.isEmpty()) return 0.0
    return left.intersect(right).size.toDouble() / left.union(right).size
}

private fun normalizeEpisodeTitle(title: String): Set<String> =
    title.lowercase().split(Regex("[^a-z0-9]+")).filterNot { it.isBlank() }.toSet()

/** Pairs each TMDB season episode with the OMDb episode describing the same story, by title -- used to recover
 * OMDb's canonical episode number (and `imdb_id`) for shows where TMDB's own `episode_number` doesn't match it
 * (see [SeriesService.importSeasonsAndEpisodes]). Greedy highest-similarity-first assignment so no OMDb episode is
 * claimed by two different TMDB episodes (relevant for two-parters, whose titles are otherwise near-identical --
 * see the "never reuses" test). A TMDB episode whose best available match falls below [TITLE_MATCH_THRESHOLD] is
 * omitted from the result entirely, not force-matched to whatever scored highest -- callers fall back to TMDB's
 * own number for it instead. Keyed by TMDB's own `episodeNumber`, which is unique within one season by construction
 * (that's also the DB's own uniqueness key for an episode within a season). */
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
