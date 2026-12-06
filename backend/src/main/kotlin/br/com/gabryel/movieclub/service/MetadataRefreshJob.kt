package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.repositories.EpisodeRepository
import br.com.gabryel.movieclub.db.repositories.MovieRepository
import br.com.gabryel.movieclub.db.repositories.SeriesRepository
import br.com.gabryel.movieclub.db.repositories.dto.RefreshCandidateRow
import kotlinx.coroutines.delay
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.TimeZone
import kotlinx.datetime.minus
import kotlinx.datetime.toLocalDateTime
import org.slf4j.LoggerFactory
import kotlin.math.ceil
import kotlin.time.Clock
import kotlin.time.Duration
import kotlin.time.Duration.Companion.days
import kotlin.time.Duration.Companion.seconds

private val logger = LoggerFactory.getLogger("MetadataRefreshJob")

data class MetadataRefreshResult(
    val totalCatalogSize: Long,
    val budget: Int,
    val candidatesConsidered: Int,
    val succeeded: Int,
    val failed: Int,
)

private sealed class Candidate(val row: RefreshCandidateRow) {
    class Movie(row: RefreshCandidateRow) : Candidate(row)

    class Series(row: RefreshCandidateRow) : Candidate(row)

    class Episode(row: RefreshCandidateRow) : Candidate(row)
}

/**
 * Nightly (and admin-triggerable, see `AdminService.triggerMetadataRefresh`) sweep that keeps every Movie/Series/
 * Episode's TMDB/OMDb metadata from going stale -- backfills anything never fetched, and periodically re-fetches
 * already-fetched rows since IMDB ratings drift over time.
 *
 * Budget: [budgetFraction] (20%) of the combined catalog size, recomputed each run so it stays proportional as
 * the catalog grows, within OMDb's free-tier daily quota (1,000 requests/day). Movie/Series/Episode candidates
 * are queried independently then merged and re-sorted by shared priority before the budget is applied, so a
 * stale movie doesn't lose out just because episodes outnumber movies.
 *
 * Also merges in `MovieRepository`/`SeriesRepository.findWatchlistOnlyCandidates` -- MediaItems referenced only
 * by a Watchlist entry with no Movie/Series catalog row at all (legacy entries predating `WatchlistService`'s
 * find-or-create fix). `findRefreshCandidates` alone can't see these since it only refreshes rows that already
 * exist in `Movies`/`Series`.
 *
 * Priority: not-yet-released rows sort last regardless of anything else, then no-rating rows, then oldest-fetched
 * first. A row fetched more recently than [staleAfter] ago is excluded unless released within
 * [recentReleaseWindow].
 *
 * [callDelay] paces each refresh instead of firing the whole batch back-to-back, since OMDb's quota is shared
 * with every other caller of the same key. One candidate failing doesn't stop the run -- best-effort.
 */
class MetadataRefreshJob(
    private val movieRepository: MovieRepository,
    private val seriesRepository: SeriesRepository,
    private val episodeRepository: EpisodeRepository,
    private val movieService: MovieService,
    private val seriesService: SeriesService,
    private val episodeService: EpisodeService,
    private val budgetFraction: Double = 0.2,
    private val staleAfter: Duration = 14.days,
    private val callDelay: Duration = 3.seconds,
) {
    suspend fun run(): MetadataRefreshResult {
        val totalCatalogSize = movieRepository.count() + seriesRepository.count() + episodeRepository.count()
        val budget = maxOf(1, ceil(totalCatalogSize * budgetFraction).toInt())

        val now = Clock.System.now()
        val today = now.toLocalDateTime(TimeZone.UTC).date
        val staleBefore = now - staleAfter
        val recentReleaseSince = today.minus(4, DateTimeUnit.MONTH)

        // Over-fetch [budget] from each type before merging -- the shared budget is applied only after combining
        // and re-sorting all three. Watchlist-only candidates need no separate priority handling: a never-fetched
        // row already sorts to the top tier below.
        val candidates = (
            movieRepository.findRefreshCandidates(budget, today, staleBefore, recentReleaseSince).map { Candidate.Movie(it) } +
                seriesRepository.findRefreshCandidates(budget, today, staleBefore, recentReleaseSince).map { Candidate.Series(it) } +
                episodeRepository.findRefreshCandidates(budget, today, staleBefore, recentReleaseSince).map { Candidate.Episode(it) } +
                movieRepository.findWatchlistOnlyCandidates(budget).map { Candidate.Movie(it) } +
                seriesRepository.findWatchlistOnlyCandidates(budget).map { Candidate.Series(it) }
        )
            .sortedWith(
                compareBy(
                    { it.row.isUnreleased },
                    { it.row.imdbRating != null },
                    { it.row.metadataFetchedAt?.toEpochMilliseconds() ?: Long.MIN_VALUE },
                ),
            )
            .take(budget)

        var succeeded = 0
        var failed = 0
        for (candidate in candidates) {
            runCatching { refresh(candidate) }
                .onSuccess { succeeded++ }
                .onFailure {
                    failed++
                    logger.warn("Failed to refresh metadata for candidate {} ({})", candidate.row.id, candidate.row.imdbId, it)
                }
            delay(callDelay)
        }

        return MetadataRefreshResult(totalCatalogSize, budget, candidates.size, succeeded, failed)
    }

    private suspend fun refresh(candidate: Candidate) {
        when (candidate) {
            is Candidate.Movie -> movieService.refreshByImdbId(candidate.row.imdbId, candidate.row.tmdbId)
            is Candidate.Series -> seriesService.refreshByImdbId(candidate.row.imdbId, candidate.row.tmdbId)
            is Candidate.Episode -> episodeService.refreshCatalogMetadata(candidate.row.id)
        }
    }
}
