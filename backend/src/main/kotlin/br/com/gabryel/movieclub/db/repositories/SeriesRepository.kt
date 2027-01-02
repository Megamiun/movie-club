package br.com.gabryel.movieclub.db.repositories

import br.com.gabryel.movieclub.db.DisplayTitlePreference
import br.com.gabryel.movieclub.db.repositories.dto.CatalogTitleInfo
import br.com.gabryel.movieclub.db.repositories.dto.RefreshCandidateRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesCatalogRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesRow
import br.com.gabryel.movieclub.db.repositories.dto.TmdbSeriesMetadata
import kotlinx.datetime.LocalDate
import kotlin.time.Instant
import kotlin.uuid.Uuid

interface SeriesRepository {
    fun create(clubId: Uuid, chosenById: Uuid, imdbId: String, metadata: TmdbSeriesMetadata, mediaItemId: Uuid? = null): SeriesRow

    /** Idempotent: an existing follow keeps its own [chosenById]. */
    fun follow(clubId: Uuid, chosenById: Uuid, globalSeriesId: Uuid)

    /** Same idea as [MovieRepository.findOrCreateCatalogEntry], for the Series catalog. */
    fun findOrCreateCatalogEntry(imdbId: String, metadata: TmdbSeriesMetadata, mediaItemId: Uuid?): Uuid

    fun findById(id: Uuid): SeriesRow?

    fun listByClub(clubId: Uuid): List<SeriesRow>

    fun findByClubAndImdbId(clubId: Uuid, imdbId: String): SeriesRow?

    /** Batched [findByClubAndImdbId] -- caller looks up the flat result by each row's own `imdbId`. */
    fun findByClubAndImdbIds(clubId: Uuid, imdbIds: List<String>): List<SeriesRow>

    /** Given a *global* series id, finds the acting member's own club's pick of it -- used to authorize
     * Season/Episode, which have no club of their own since they're shared across every club following the series. */
    fun findClubSeriesForMember(seriesId: Uuid, memberId: Uuid): SeriesRow?

    /** The global catalog row by its own id, no club pick involved. */
    fun findCatalogById(globalSeriesId: Uuid): SeriesCatalogRow?

    fun findCatalogByMediaItemId(mediaItemId: Uuid): SeriesCatalogRow?

    fun findCatalogByTmdbId(tmdbId: String): SeriesCatalogRow?

    /** The catalog row's own `imdbId`/`tmdbId` by *global* id, with no member/pick context needed -- for callers
     * that have no acting member to authorize against (e.g. a system-triggered refresh). */
    fun findGlobalCatalogById(globalSeriesId: Uuid): RefreshCandidateRow?

    fun updateDisplayTitle(
        seriesId: Uuid,
        customTitle: String? = null,
        preference: DisplayTitlePreference,
        displayLanguageCode: String? = null,
    ): SeriesRow

    fun updateTmdbMetadata(seriesId: Uuid, metadata: TmdbSeriesMetadata, mediaItemId: Uuid? = null): SeriesRow

    /** Same as [MovieRepository.findCatalogTitleInfoByMediaItemIds], for the Series catalog. */
    fun findCatalogTitleInfoByMediaItemIds(mediaItemIds: List<Uuid>): Map<Uuid, CatalogTitleInfo>

    /** Same ordering as [MovieRepository.findRefreshCandidates], for the Series catalog. */
    fun findRefreshCandidates(limit: Int, today: LocalDate, staleBefore: Instant, recentReleaseSince: LocalDate): List<RefreshCandidateRow>

    fun count(): Long

    /** Same as [MovieRepository.findWatchlistOnlyCandidates], for the Series catalog instead. */
    fun findWatchlistOnlyCandidates(limit: Int): List<RefreshCandidateRow>

    fun upsertReview(
        seriesId: Uuid,
        memberId: Uuid,
        qualityOptionId: Uuid? = null,
        sentimentOptionId: Uuid? = null,
        comment: String? = null,
    ): SeriesReviewRow

    fun findReview(seriesId: Uuid, memberId: Uuid): SeriesReviewRow?

    /** Same atomic-upsert shape as [MovieRepository.updateReviewQuality] -- avoids racing a concurrent
     * sentiment update on a first-time rating. */
    fun updateReviewQuality(seriesId: Uuid, memberId: Uuid, qualityOptionId: Uuid?): SeriesReviewRow

    /** Same as [updateReviewQuality], for [sentimentOptionId]. */
    fun updateReviewSentiment(seriesId: Uuid, memberId: Uuid, sentimentOptionId: Uuid?): SeriesReviewRow

    fun listReviews(seriesId: Uuid): List<SeriesReviewRow>

    /** Repoints every review using [oldOptionId] to [newOptionId] -- used when a rating option is deleted. */
    fun reassignRatingOption(oldOptionId: Uuid, newOptionId: Uuid)
}
