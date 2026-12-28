package br.com.gabryel.movieclub.db.repositories

import br.com.gabryel.movieclub.db.DisplayTitlePreference
import br.com.gabryel.movieclub.db.repositories.dto.CatalogTitleInfo
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.RefreshCandidateRow
import br.com.gabryel.movieclub.db.repositories.dto.TmdbMovieMetadata
import kotlinx.datetime.LocalDate
import kotlin.time.Instant
import kotlin.uuid.Uuid

interface MovieRepository {
    fun create(
        meetingId: Uuid,
        chosenById: Uuid,
        imdbId: String,
        metadata: TmdbMovieMetadata,
        mediaItemId: Uuid? = null,
        watchLink: String? = null,
    ): MovieRow

    /** Catalog upsert that [create] uses, for callers that need the row without a pick. */
    fun findOrCreateCatalogEntry(imdbId: String, metadata: TmdbMovieMetadata, mediaItemId: Uuid?): Uuid

    fun findById(id: Uuid): MovieRow?

    fun findByMeetingAndImdbId(meetingId: Uuid, imdbId: String): MovieRow?

    fun listByMeeting(meetingId: Uuid): List<MovieRow>

    /** Batched [listByMeeting] -- caller groups the flat result by each row's own `meetingId`. */
    fun listByMeetings(meetingIds: List<Uuid>): List<MovieRow>

    fun updateMeeting(movieId: Uuid, newMeetingId: Uuid): MovieRow

    fun updateDisplayTitle(
        movieId: Uuid,
        customTitle: String? = null,
        preference: DisplayTitlePreference,
        displayLanguageCode: String? = null,
    ): MovieRow

    fun updateWatchLink(movieId: Uuid, watchLink: String? = null): MovieRow

    fun updateTmdbMetadata(movieId: Uuid, metadata: TmdbMovieMetadata, mediaItemId: Uuid? = null): MovieRow

    /** Reverse lookup from MediaItem to its catalog title info. Absent when no catalog row backs it. */
    fun findCatalogTitleInfoByMediaItemIds(mediaItemIds: List<Uuid>): Map<Uuid, CatalogTitleInfo>

    /** Refresh candidates: unreleased last, then no-rating first, then oldest-fetched. */
    fun findRefreshCandidates(limit: Int, today: LocalDate, staleBefore: Instant, recentReleaseSince: LocalDate): List<RefreshCandidateRow>

    fun count(): Long

    /** MOVIE MediaItems that a Watchlist entry references but no catalog row backs. */
    fun findWatchlistOnlyCandidates(limit: Int): List<RefreshCandidateRow>

    fun delete(movieId: Uuid)

    /** [movieId] is the global catalog id, not a pick's id. */
    fun upsertReview(
        movieId: Uuid,
        memberId: Uuid,
        qualityOptionId: Uuid? = null,
        sentimentOptionId: Uuid? = null,
        comment: String? = null,
    ): MovieReviewRow

    fun findReview(movieId: Uuid, memberId: Uuid): MovieReviewRow?

    /** Sets only [qualityOptionId], leaving other fields untouched. */
    fun updateReviewQuality(movieId: Uuid, memberId: Uuid, qualityOptionId: Uuid?): MovieReviewRow

    /** Same as [updateReviewQuality], for `sentimentOptionId`. */
    fun updateReviewSentiment(movieId: Uuid, memberId: Uuid, sentimentOptionId: Uuid?): MovieReviewRow

    fun listReviews(movieId: Uuid): List<MovieReviewRow>

    /** Batched [listReviews] -- caller groups the flat result by each row's own `movieId`. */
    fun listReviewsByMovies(movieIds: List<Uuid>): List<MovieReviewRow>

    /** Repoints every review using [oldOptionId] to [newOptionId] -- used when a rating option is deleted. */
    fun reassignRatingOption(oldOptionId: Uuid, newOptionId: Uuid)
}
