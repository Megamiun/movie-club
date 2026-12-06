package br.com.gabryel.movieclub.service.csvimport

import br.com.gabryel.movieclub.db.MediaItemType
import br.com.gabryel.movieclub.db.RatingScaleType
import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.RatingScaleType.SENTIMENT
import br.com.gabryel.movieclub.db.repositories.EpisodeRepository
import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.MovieRepository
import br.com.gabryel.movieclub.db.repositories.RatingScaleRepository
import br.com.gabryel.movieclub.db.repositories.SeasonRepository
import br.com.gabryel.movieclub.db.repositories.SeriesRepository
import br.com.gabryel.movieclub.db.repositories.WatchlistRepository
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.TmdbMovieMetadata
import br.com.gabryel.movieclub.db.repositories.dto.TmdbSeriesMetadata
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.service.ClubService
import br.com.gabryel.movieclub.service.EpisodeService
import br.com.gabryel.movieclub.service.MovieService
import br.com.gabryel.movieclub.service.SeriesService
import br.com.gabryel.movieclub.service.TITLE_MATCH_THRESHOLD
import br.com.gabryel.movieclub.service.WatchlistService
import br.com.gabryel.movieclub.service.episodeTitleSimilarity
import java.io.InputStream
import kotlin.uuid.Uuid

data class ImportMemberMapping(
    val choiceInitial: String,
    val csvDisplayName: String,
    val memberId: Uuid,
)

data class ImportRowIssue(
    val row: Int,
    val reason: String,
)

data class ImportResult(
    val created: Int,
    val updated: Int,
    val skipped: List<ImportRowIssue>,
    val warnings: List<ImportRowIssue>,
)

class ImportService(
    private val clubService: ClubService,
    private val meetingRepository: MeetingRepository,
    private val movieRepository: MovieRepository,
    private val movieService: MovieService,
    private val seriesRepository: SeriesRepository,
    private val seriesService: SeriesService,
    private val seasonRepository: SeasonRepository,
    private val episodeRepository: EpisodeRepository,
    private val episodeService: EpisodeService,
    private val watchlistRepository: WatchlistRepository,
    private val watchlistService: WatchlistService,
    private val ratingScaleRepository: RatingScaleRepository,
) {
    suspend fun importMovies(
        clubId: Uuid,
        actingMemberId: Uuid,
        input: InputStream,
        mappings: List<ImportMemberMapping>,
    ): ImportResult {
        clubService.requireAdmin(clubId, actingMemberId)
        val rows = MoviesCsvParser.parse(input)
        validateMappingCoverage(
            initials = rows.map { it.choiceInitial }.filter { it.isNotBlank() }.toSet(),
            displayNames = rows.flatMap { it.ratingsByDisplayName.keys }.toSet(),
            mappings = mappings,
        )
        val initialToMember = mappings.byInitial()
        val scalesByType = loadScalesWithOptions(clubId)

        var created = 0
        val skipped = mutableListOf<ImportRowIssue>()
        val warnings = mutableListOf<ImportRowIssue>()

        rows
            .filter { it.date == null }
            .forEach { skipped.add(ImportRowIssue(it.rowNumber, "No resolvable meeting date")) }

        rows.filter { it.date != null }.groupBy { it.date!! }.forEach { (date, group) ->
            val assignedMemberId = initialToMember[group.first().choiceInitial]
            val meeting = meetingRepository.findByClubAndDate(clubId, date) ?: meetingRepository.create(
                clubId,
                date,
                assignedMemberId,
            )

            group.forEach { row ->
                // No IMDB id means nothing chosen/identified yet -- movies.imdb_id is required, so skip.
                val imdbId = row.imdbId ?: return@forEach
                val chosenById = initialToMember[row.choiceInitial]
                if (chosenById == null) {
                    skipped.add(ImportRowIssue(row.rowNumber, "Unmapped Choice initial '${row.choiceInitial}'"))
                    return@forEach
                }

                val existing = movieRepository.findByMeetingAndImdbId(meeting.id, imdbId)
                val movie = if (existing != null) {
                    skipped.add(ImportRowIssue(row.rowNumber, "already imported"))
                    existing
                } else {
                    created++
                    // originalTitle is NOT NULL but unknown yet -- just a placeholder until the TMDB refresh below fills it in.
                    val placeholderMetadata = TmdbMovieMetadata(
                        originalTitle = imdbId,
                        translations = emptyList(),
                    )
                    val inserted =
                        movieRepository.create(meeting.id, chosenById, imdbId, placeholderMetadata, watchLink = row.watchLink)

                    runCatching { movieService.refreshMetadata(inserted.id, actingMemberId) }.getOrElse {
                        warnings.add(ImportRowIssue(row.rowNumber, "TMDB refresh failed: ${it.message}"))
                        inserted
                    }
                }

                applyRatings(
                    row.ratingsByDisplayName,
                    mappings.byDisplayName(),
                    scalesByType,
                    warnings,
                    row.rowNumber,
                ) { memberId, quality, sentiment ->
                    // Keyed by the global movie, not the pick -- see MovieRow.globalMovieId.
                    movieRepository.upsertReview(movie.globalMovieId, memberId, quality, sentiment)
                }
            }
        }

        return ImportResult(created, 0, skipped, warnings)
    }

    suspend fun importSeries(
        clubId: Uuid,
        actingMemberId: Uuid,
        input: InputStream,
        mappings: List<ImportMemberMapping>,
    ): ImportResult {
        clubService.requireAdmin(clubId, actingMemberId)
        val blocks = SeriesCsvParser.parse(input)
        validateMappingCoverage(
            initials = blocks.map { it.header.choiceInitial }.toSet(),
            displayNames = blocks.flatMap { it.header.ratingsByDisplayName.keys }.toSet(),
            mappings = mappings,
        )

        val initialToMember = mappings.byInitial()
        val nameToMember = mappings.byDisplayName()
        val scalesByType = loadScalesWithOptions(clubId)

        var created = 0
        val skipped = mutableListOf<ImportRowIssue>()
        val warnings = mutableListOf<ImportRowIssue>()

        blocks.forEach { block ->
            val header = block.header
            val imdbId = header.imdbId
            if (imdbId == null) {
                // series.imdb_id is NOT NULL -- skip until the CSV has an IMDB Id column to read.
                skipped.add(
                    ImportRowIssue(
                        header.rowNumber,
                        "Missing IMDB Id for series '${header.title}' -- add the IMDB Id column to import",
                    ),
                )
                return@forEach
            }
            val chosenById = initialToMember[header.choiceInitial]
            if (chosenById == null) {
                skipped.add(ImportRowIssue(header.rowNumber, "Unmapped Choice initial '${header.choiceInitial}'"))
                return@forEach
            }

            val existingSeries = seriesRepository.findByClubAndImdbId(clubId, imdbId)
            val series = if (existingSeries != null) {
                skipped.add(ImportRowIssue(header.rowNumber, "already imported"))
                existingSeries
            } else {
                created++
                val csvMetadata = TmdbSeriesMetadata(
                    originalTitle = header.title,
                    translations = emptyList(),
                )

                val inserted = seriesRepository.create(clubId, chosenById, imdbId, csvMetadata)
                runCatching { seriesService.refreshMetadata(inserted.id, actingMemberId) }.getOrElse {
                    warnings.add(
                        ImportRowIssue(header.rowNumber, "TMDB refresh failed: ${it.message}"),
                    )
                    inserted
                }
            }

            applyRatings(
                header.ratingsByDisplayName,
                nameToMember,
                scalesByType,
                warnings,
                header.rowNumber,
            ) { memberId, quality, sentiment ->
                seriesRepository.upsertReview(series.globalSeriesId, memberId, quality, sentiment)
            }

            // Best effort: pulls the full season/episode catalog from TMDB first, so CSV rows below match real
            // (season, episode) numbers instead of defining the catalog themselves. Falls back to creating
            // seasons/episodes straight from the CSV if TMDB matching fails.
            val bulkImported = runCatching { seriesService.importSeasonsAndEpisodes(series.id, actingMemberId) }
                .onSuccess { created += it }
                .onFailure {
                    warnings.add(
                        ImportRowIssue(header.rowNumber, "Could not import full series from TMDB: ${it.message}"),
                    )
                }
                .isSuccess

            block.seasons.forEach seasonBlock@{ seasonBlock ->
                val existingSeason = seasonRepository
                    .listBySeries(series.globalSeriesId).find { it.number == seasonBlock.header.number }

                val season = existingSeason ?: if (bulkImported) {
                    warnings.add(
                        ImportRowIssue(
                            seasonBlock.header.rowNumber,
                            "Season ${seasonBlock.header.number} not found in TMDB for this series",
                        ),
                    )
                    return@seasonBlock
                } else {
                    seasonRepository.create(series.globalSeriesId, seasonBlock.header.number).also { created++ }
                }

                applyRatings(
                    seasonBlock.header.ratingsByDisplayName,
                    nameToMember,
                    scalesByType,
                    warnings,
                    seasonBlock.header.rowNumber,
                ) { memberId, quality, sentiment ->
                    seasonRepository.upsertReview(season.id, memberId, quality, sentiment)
                }

                seasonBlock.episodes.forEach episodeRow@{ episodeRow ->
                    val episodesInSeason = episodeRepository.listBySeason(season.id)
                    // Falls back to a title match when the number lookup misses -- covers an episode bulk-imported
                    // under a stale number before OMDb-sourced numbering existed, since that import never renumbers
                    // an existing row.
                    val existingEpisode = episodesInSeason.find { it.number == episodeRow.number }
                        ?: episodeRow.title?.let { csvTitle ->
                            episodesInSeason.find { existing ->
                                existing.title != null && episodeTitleSimilarity(existing.title, csvTitle) >= TITLE_MATCH_THRESHOLD
                            }
                        }

                    val meetingId = episodeRow.date?.let { date ->
                        (meetingRepository.findByClubAndDate(clubId, date) ?: meetingRepository.create(clubId, date))
                            .id
                    }

                    val episode = existingEpisode ?: if (bulkImported) {
                        warnings.add(
                            ImportRowIssue(
                                episodeRow.rowNumber,
                                "Episode ${episodeRow.number} not found in TMDB for season ${seasonBlock.header.number}",
                            ),
                        )
                        return@episodeRow
                    } else {
                        val inserted = episodeRepository.create(season.id, episodeRow.number, episodeRow.title)
                        created++
                        runCatching { episodeService.refreshMetadata(inserted.id, actingMemberId) }.getOrElse {
                            warnings.add(
                                ImportRowIssue(episodeRow.rowNumber, "TMDB refresh failed: ${it.message}"),
                            )
                            inserted
                        }
                    }

                    // Runs unconditionally, not just on first creation -- under bulk import the episode is usually
                    // already pre-created, so this is the only place the CSV row's meeting assignment gets applied.
                    if (meetingId != null) episodeRepository.assignToMeeting(episode.id, meetingId)

                    applyRatings(
                        episodeRow.ratingsByDisplayName,
                        nameToMember,
                        scalesByType,
                        warnings,
                        episodeRow.rowNumber,
                    ) { memberId, quality, sentiment ->
                        episodeRepository.upsertReview(episode.id, memberId, quality, sentiment)
                    }
                }
            }
        }

        return ImportResult(created, 0, skipped, warnings)
    }

    suspend fun importReserve(
        clubId: Uuid,
        actingMemberId: Uuid,
        input: InputStream,
        mappings: List<ImportMemberMapping>,
    ): ImportResult {
        clubService.requireAdmin(clubId, actingMemberId)
        val rows = ReserveCsvParser.parse(input)
        validateMappingCoverage(
            initials = emptySet(),
            displayNames = rows.map { it.csvDisplayName }.toSet(),
            mappings = mappings,
        )
        val nameToMember = mappings.byDisplayName()

        var created = 0
        val skipped = mutableListOf<ImportRowIssue>()
        val warnings = mutableListOf<ImportRowIssue>()
        val existingByClub = watchlistRepository.listByClub(clubId)

        rows.forEachIndexed { index, row ->
            val memberId = nameToMember.getValue(row.csvDisplayName)
            val alreadyExists = existingByClub.any { it.memberId == memberId && it.title == row.title }
            if (alreadyExists) {
                skipped.add(ImportRowIssue(index + 1, "already imported"))
            } else {
                val type = when (row.category) {
                    WatchlistCategory.MOVIE -> MediaItemType.MOVIE
                    WatchlistCategory.SERIES -> MediaItemType.SERIES
                }
                val added = watchlistService.addEntryByTitleSearch(clubId, memberId, type, row.title)
                if (added != null) {
                    created++
                } else {
                    warnings.add(ImportRowIssue(index + 1, "Could not find TMDB metadata for '${row.title}'"))
                }
            }
        }

        return ImportResult(created, 0, skipped, warnings)
    }

    /** Matches each CSV row's free-text "Movie" title against the club's already-imported picks by fuzzy title
     * similarity ([episodeTitleSimilarity]/[TITLE_MATCH_THRESHOLD]) -- this file has no IMDB id to match by
     * exactly. Tries both `originalTitle` and `customTitle`. A below-threshold match is skipped with a warning.
     *
     * [MovieRepository.upsertReview] always overwrites quality/sentiment/comment together, so this reads each
     * member's current review first and passes quality/sentiment back unchanged -- a comments-only re-run can't
     * silently clear an existing rating. */
    suspend fun importComments(
        clubId: Uuid,
        actingMemberId: Uuid,
        input: InputStream,
        mappings: List<ImportMemberMapping>,
    ): ImportResult {
        clubService.requireAdmin(clubId, actingMemberId)
        val rows = CommentsCsvParser.parse(input)
        validateMappingCoverage(
            initials = emptySet(),
            displayNames = rows.flatMap { it.commentsByDisplayName.keys }.toSet(),
            mappings = mappings,
        )
        val nameToMember = mappings.byDisplayName()
        val clubMovies = movieRepository.listByMeetings(meetingRepository.listByClub(clubId).map { it.id })

        var updated = 0
        val skipped = mutableListOf<ImportRowIssue>()
        val warnings = mutableListOf<ImportRowIssue>()

        rows.forEach { row ->
            val movie = clubMovies
                .map { it to titleSimilarity(it, row.movieTitle) }
                .filter { it.second >= TITLE_MATCH_THRESHOLD }
                .maxByOrNull { it.second }
                ?.first

            if (movie == null) {
                skipped.add(ImportRowIssue(row.rowNumber, "No matching movie found for '${row.movieTitle}'"))
                return@forEach
            }

            row.commentsByDisplayName.forEach { (displayName, comment) ->
                val memberId = nameToMember[displayName]
                if (memberId == null) {
                    warnings.add(ImportRowIssue(row.rowNumber, "Unmapped comment column '$displayName'"))
                    return@forEach
                }

                // Keyed by the global movie, not the pick -- see MovieRow.globalMovieId.
                val existingReview = movieRepository.findReview(movie.globalMovieId, memberId)
                movieRepository.upsertReview(
                    movie.globalMovieId,
                    memberId,
                    existingReview?.qualityOptionId,
                    existingReview?.sentimentOptionId,
                    comment,
                )
                updated++
            }
        }

        return ImportResult(0, updated, skipped, warnings)
    }

    private fun titleSimilarity(movie: MovieRow, csvTitle: String): Double {
        val originalScore = episodeTitleSimilarity(movie.originalTitle, csvTitle)
        val customScore = movie.customTitle?.let { episodeTitleSimilarity(it, csvTitle) } ?: 0.0
        return maxOf(originalScore, customScore)
    }

    private fun loadScalesWithOptions(clubId: Uuid): Map<RatingScaleType, Map<String, Uuid>> =
        ratingScaleRepository.findScales(clubId).associate { scale ->
            scale.type to ratingScaleRepository.findOptions(scale.id).associate { it.label to it.id }
        }

    private fun validateMappingCoverage(
        initials: Set<String>,
        displayNames: Set<String>,
        mappings: List<ImportMemberMapping>,
    ) {
        val missingInitials = initials - mappings.map { it.choiceInitial }.toSet()
        val missingNames = displayNames - mappings.map { it.csvDisplayName }.toSet()

        if (missingInitials.isNotEmpty() || missingNames.isNotEmpty())
            throw BadRequestException("Unmapped identities in CSV: initials=$missingInitials, displayNames=$missingNames")
    }

    private fun applyRatings(
        ratingsByDisplayName: Map<String, RatingPair>,
        nameToMember: Map<String, Uuid>,
        scalesByType: Map<RatingScaleType, Map<String, Uuid>>,
        warnings: MutableList<ImportRowIssue>,
        rowNumber: Int,
        upsert: (memberId: Uuid, qualityOptionId: Uuid?, sentimentOptionId: Uuid?) -> Unit,
    ) {
        ratingsByDisplayName.forEach { (displayName, pair) ->
            if (pair.qualityLabel == null && pair.sentimentLabel == null)
                return@forEach

            val memberId = nameToMember[displayName]
            if (memberId == null) {
                warnings.add(ImportRowIssue(rowNumber, "Unmapped rating column '$displayName'"))
                return@forEach
            }

            val qualityOptionId = pair.qualityLabel?.let { label ->
                scalesByType[QUALITY]?.get(label) ?: run {
                    warnings.add(ImportRowIssue(rowNumber, "Unknown quality label '$label'"))
                    null
                }
            }
            val sentimentOptionId = pair.sentimentLabel?.let { label ->
                scalesByType[SENTIMENT]?.get(label) ?: run {
                    warnings.add(ImportRowIssue(rowNumber, "Unknown sentiment label '$label'"))
                    null
                }
            }
            if (qualityOptionId != null || sentimentOptionId != null)
                upsert(memberId, qualityOptionId, sentimentOptionId)
        }
    }

    private fun List<ImportMemberMapping>.byInitial(): Map<String, Uuid> = associate { it.choiceInitial to it.memberId }

    private fun List<ImportMemberMapping>.byDisplayName(): Map<String, Uuid> =
        associate { it.csvDisplayName to it.memberId }
}
