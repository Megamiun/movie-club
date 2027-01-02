package br.com.gabryel.movieclub.db.repositories

import br.com.gabryel.movieclub.db.repositories.dto.EpisodeReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeSearchRow
import br.com.gabryel.movieclub.db.repositories.dto.RefreshCandidateRow
import br.com.gabryel.movieclub.db.repositories.dto.TmdbEpisodeMetadata
import kotlinx.datetime.LocalDate
import kotlin.time.Instant
import kotlin.uuid.Uuid

interface EpisodeRepository {
    /** Finds the global episode for ([seasonId], [number]) if any club has already added it, otherwise creates it. */
    fun create(seasonId: Uuid, number: Int, title: String? = null): EpisodeRow

    fun findById(id: Uuid): EpisodeRow?

    /** Batched [findById]. Unknown ids are left out. */
    fun findByIds(ids: List<Uuid>): List<EpisodeRow>

    fun listBySeason(seasonId: Uuid): List<EpisodeRow>

    fun listByMeeting(meetingId: Uuid): List<EpisodeRow>

    /** Batched [listByMeeting], grouped by meeting. */
    fun listByMeetings(meetingIds: List<Uuid>): Map<Uuid, List<EpisodeRow>>

    /** Earliest episode of [globalSeriesId] that [clubId] has not scheduled, or null. */
    fun findNextUnscheduled(clubId: Uuid, globalSeriesId: Uuid): EpisodeRow?

    /** Global ids of the series [clubId] has started but not finished, the last scheduled first. Specials don't count as unfinished. */
    fun listUnderwaySeriesIds(clubId: Uuid): List<Uuid>

    /** The `imdb_id` of the episode's parent series. */
    fun findSeriesImdbId(episodeId: Uuid): String?

    /** Batched form of [findSeriesImdbId] for multiple episodes at once, keyed by episode id. */
    fun findSeriesImdbIds(episodeIds: List<Uuid>): Map<Uuid, String>

    /** Idempotent: schedules the episode for [meetingId]. */
    fun assignToMeeting(episodeId: Uuid, meetingId: Uuid)

    /** Schedules every meeting's episodes, or none if it fails. Returns only the ones that weren't there yet, by meeting. */
    fun assignToMeetings(episodeIdsByMeeting: Map<Uuid, List<Uuid>>): Map<Uuid, List<Uuid>>

    /** Removes only this meeting's assignment. */
    fun unassignFromMeeting(episodeId: Uuid, meetingId: Uuid)

    fun updateTmdbMetadata(episodeId: Uuid, metadata: TmdbEpisodeMetadata, mediaItemId: Uuid? = null): EpisodeRow

    /** The episode linked to [mediaItemId]. */
    fun findIdByMediaItemId(mediaItemId: Uuid): Uuid?

    /** Refresh candidates: unreleased last, then no-rating first, then oldest-fetched. */
    fun findRefreshCandidates(limit: Int, today: LocalDate, staleBefore: Instant, recentReleaseSince: LocalDate): List<RefreshCandidateRow>

    /** Total episode count, refreshable or not. */
    fun count(): Long

    fun upsertReview(
        episodeId: Uuid,
        memberId: Uuid,
        qualityOptionId: Uuid? = null,
        sentimentOptionId: Uuid? = null,
        comment: String? = null,
    ): EpisodeReviewRow

    fun findReview(episodeId: Uuid, memberId: Uuid): EpisodeReviewRow?

    /** Sets only [qualityOptionId], leaving sentiment and comment untouched. */
    fun updateReviewQuality(episodeId: Uuid, memberId: Uuid, qualityOptionId: Uuid?): EpisodeReviewRow

    /** Same as [updateReviewQuality], for `sentimentOptionId` instead. */
    fun updateReviewSentiment(episodeId: Uuid, memberId: Uuid, sentimentOptionId: Uuid?): EpisodeReviewRow

    fun listReviews(episodeId: Uuid): List<EpisodeReviewRow>

    /** Batched [listReviews]. Callers group the flat result by episodeId. */
    fun listReviewsByEpisodes(episodeIds: List<Uuid>): List<EpisodeReviewRow>

    /** Repoints reviews from [oldOptionId] to [newOptionId] when a rating option is deleted. */
    fun reassignRatingOption(oldOptionId: Uuid, newOptionId: Uuid)
}
