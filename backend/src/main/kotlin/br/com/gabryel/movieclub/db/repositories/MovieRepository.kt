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

    /** Same catalog upsert [create] uses internally, exposed standalone for callers that need the catalog row
     * (e.g. its `translations`) without picking the movie to a meeting -- see `WatchlistService`. */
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

    /** Reverse lookup from MediaItem to its catalog row's `originalLanguage`/`translations`, keyed by
     * `Movies.mediaItemId` -- lets a Watchlist entry (no Movie pick of its own) resolve a title. MediaItems with
     * no matching catalog row are simply absent from the result. */
    fun findCatalogTitleInfoByMediaItemIds(mediaItemIds: List<Uuid>): Map<Uuid, CatalogTitleInfo>

    /** Candidates for `MetadataRefreshJob`, ordered: not-yet-released rows sort last (nothing to usefully refresh
     * yet), then no-rating-first, then oldest-fetched-first. Eligible: never-fetched, released on/after
     * [recentReleaseSince] (still-moving ratings), or fetched before [staleBefore]. */
    fun findRefreshCandidates(limit: Int, today: LocalDate, staleBefore: Instant, recentReleaseSince: LocalDate): List<RefreshCandidateRow>

    /** `MetadataRefreshJob` computes its nightly budget as a percentage of the combined Movie/Series/Episode total. */
    fun count(): Long

    /** MediaItems of type MOVIE referenced by a Watchlist entry but with no matching catalog row at all --
     * distinct from [findRefreshCandidates], which only refreshes rows that already exist. Backfills entries
     * added straight to a Watchlist before `WatchlistService` ensured a catalog row always came with them. */
    fun findWatchlistOnlyCandidates(limit: Int): List<RefreshCandidateRow>

    fun delete(movieId: Uuid)

    /** [movieId] here (and below) is the *global* catalog id ([MovieRow.globalMovieId]), not a pick's id --
     * callers resolve pick -> global before calling in (see `MovieService`). */
    fun upsertReview(
        movieId: Uuid,
        memberId: Uuid,
        qualityOptionId: Uuid? = null,
        sentimentOptionId: Uuid? = null,
        comment: String? = null,
    ): MovieReviewRow

    fun findReview(movieId: Uuid, memberId: Uuid): MovieReviewRow?

    /** Touches only [qualityOptionId], unlike [upsertReview] -- so a concurrent sentiment/comment update can
     * never be clobbered by this call. */
    fun updateReviewQuality(movieId: Uuid, memberId: Uuid, qualityOptionId: Uuid?): MovieReviewRow

    /** Same as [updateReviewQuality], for `sentimentOptionId`. */
    fun updateReviewSentiment(movieId: Uuid, memberId: Uuid, sentimentOptionId: Uuid?): MovieReviewRow

    fun listReviews(movieId: Uuid): List<MovieReviewRow>

    /** Batched [listReviews] -- caller groups the flat result by each row's own `movieId`. */
    fun listReviewsByMovies(movieIds: List<Uuid>): List<MovieReviewRow>

    /** Repoints every review using [oldOptionId] to [newOptionId] -- used when a rating option is deleted. */
    fun reassignRatingOption(oldOptionId: Uuid, newOptionId: Uuid)
}
