package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.EntityType.SEASON_REVIEW
import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.RatingScaleType.SENTIMENT
import br.com.gabryel.movieclub.db.repositories.SeasonRepository
import br.com.gabryel.movieclub.db.repositories.SeriesRepository
import br.com.gabryel.movieclub.db.repositories.dto.SeasonReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.SeasonRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesRow
import br.com.gabryel.movieclub.exception.ForbiddenException
import br.com.gabryel.movieclub.exception.NotFoundException
import kotlin.uuid.Uuid

class SeasonService(
    private val seasonRepository: SeasonRepository,
    private val seriesRepository: SeriesRepository,
    private val clubService: ClubService,
    private val auditLogService: AuditLogService,
) {
    /** [seriesId] here is the club-scoped pick id (same one [SeriesService] uses), since adding/listing seasons
     * is an operation on "my club's series" -- it's resolved to the underlying global series id before touching
     * [seasonRepository], since Season is shared across every club following the series. */
    fun addSeason(seriesId: Uuid, actingMemberId: Uuid, number: Int, title: String? = null): SeasonRow {
        val series = requireClubSeriesAccess(seriesId, actingMemberId)
        return seasonRepository.create(series.globalSeriesId, number, title)
    }

    fun listSeasons(seriesId: Uuid, actingMemberId: Uuid): List<SeasonRow> {
        val series = requireClubSeriesAccess(seriesId, actingMemberId)
        return seasonRepository.listBySeries(series.globalSeriesId)
    }

    /** [seasonId] here is the *global* season id, same as [rate] -- access is derived the same way, by finding the
     * acting member's own club's pick of the season's parent series. */
    fun getById(seasonId: Uuid, actingMemberId: Uuid): SeasonRow {
        val season = seasonRepository.findById(seasonId) ?: throw NotFoundException("Season not found")
        requireClubSeriesForMember(season.seriesId, actingMemberId)
        return season
    }

    /** Every season sharing [seasonId]'s parent series, [seasonId] included -- used to zero-pad an "S#E#" code to
     * the width of the series' own largest season number, without the caller needing to know the club-scoped pick
     * id (unlike [listSeasons], access here is derived the same way as [getById], straight from the season). */
    fun listSiblingSeasons(seasonId: Uuid, actingMemberId: Uuid): List<SeasonRow> {
        val season = seasonRepository.findById(seasonId) ?: throw NotFoundException("Season not found")
        requireClubSeriesForMember(season.seriesId, actingMemberId)
        return seasonRepository.listBySeries(season.seriesId)
    }

    /** [seasonId] here is the *global* season id (Season has no per-club fields, so routes address it directly) --
     * access is derived by finding the acting member's own club's pick of the season's parent series. */
    fun rate(
        seasonId: Uuid,
        actingMemberId: Uuid,
        qualityOptionId: Uuid? = null,
        sentimentOptionId: Uuid? = null,
        comment: String? = null,
    ): SeasonReviewRow {
        val season = seasonRepository.findById(seasonId) ?: throw NotFoundException("Season not found")
        val series = requireClubSeriesForMember(season.seriesId, actingMemberId)

        if (qualityOptionId != null)
            clubService.validateRatingOption(series.clubId, qualityOptionId, QUALITY)

        if (sentimentOptionId != null)
            clubService.validateRatingOption(series.clubId, sentimentOptionId, SENTIMENT)

        val previous = seasonRepository.findReview(seasonId, actingMemberId)
        val updated = seasonRepository.upsertReview(seasonId, actingMemberId, qualityOptionId, sentimentOptionId, comment)
        logReviewChanges(series.clubId, seasonId, actingMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Sets only the quality rating, leaving sentiment/comment untouched -- same atomic-upsert reasoning as
     * [br.com.gabryel.movieclub.service.MovieService.rateQuality]. [targetMemberId] (defaults to
     * [actingMemberId]) is deliberately not restricted to the acting member -- any club member may correct any
     * other member's quality/sentiment pick, same posture as Movie/Episode. [rate] (comment-inclusive) is *not*
     * given the same parameter -- that's what keeps comments self-only. */
    fun rateQuality(seasonId: Uuid, actingMemberId: Uuid, qualityOptionId: Uuid?, targetMemberId: Uuid = actingMemberId): SeasonReviewRow {
        val season = seasonRepository.findById(seasonId) ?: throw NotFoundException("Season not found")
        val series = requireClubSeriesForMember(season.seriesId, actingMemberId)
        if (targetMemberId != actingMemberId) clubService.requireMembership(series.clubId, targetMemberId)
        if (qualityOptionId != null) clubService.validateRatingOption(series.clubId, qualityOptionId, QUALITY)
        val previous = seasonRepository.findReview(seasonId, targetMemberId)
        val updated = seasonRepository.updateReviewQuality(seasonId, targetMemberId, qualityOptionId)
        logReviewChanges(series.clubId, seasonId, targetMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Same as [rateQuality], for the sentiment rating instead. */
    fun rateSentiment(
        seasonId: Uuid,
        actingMemberId: Uuid,
        sentimentOptionId: Uuid?,
        targetMemberId: Uuid = actingMemberId,
    ): SeasonReviewRow {
        val season = seasonRepository.findById(seasonId) ?: throw NotFoundException("Season not found")
        val series = requireClubSeriesForMember(season.seriesId, actingMemberId)
        if (targetMemberId != actingMemberId) clubService.requireMembership(series.clubId, targetMemberId)
        if (sentimentOptionId != null) clubService.validateRatingOption(series.clubId, sentimentOptionId, SENTIMENT)
        val previous = seasonRepository.findReview(seasonId, targetMemberId)
        val updated = seasonRepository.updateReviewSentiment(seasonId, targetMemberId, sentimentOptionId)
        logReviewChanges(series.clubId, seasonId, targetMemberId, actingMemberId, previous, updated)
        return updated
    }

    /** Logs one history row per review field that actually changed -- see
     * [br.com.gabryel.movieclub.service.MovieService.logReviewChanges]'s doc for the full rationale. */
    private fun logReviewChanges(
        clubId: Uuid,
        seasonId: Uuid,
        subjectMemberId: Uuid,
        changedBy: Uuid,
        previous: SeasonReviewRow?,
        updated: SeasonReviewRow,
    ) {
        if (previous?.qualityOptionId != updated.qualityOptionId) {
            auditLogService.record(
                clubId = clubId,
                entityType = SEASON_REVIEW,
                entityId = seasonId,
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
                entityType = SEASON_REVIEW,
                entityId = seasonId,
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
                entityType = SEASON_REVIEW,
                entityId = seasonId,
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
    fun findReview(seasonId: Uuid, actingMemberId: Uuid): SeasonReviewRow {
        val season = seasonRepository.findById(seasonId) ?: throw NotFoundException("Season not found")
        requireClubSeriesForMember(season.seriesId, actingMemberId)
        return seasonRepository.findReview(seasonId, actingMemberId) ?: SeasonReviewRow(seasonId, actingMemberId)
    }

    /** Every club member's review of this season -- reviews are already club-visible elsewhere (same posture as
     * [br.com.gabryel.movieclub.service.MovieService.listReviews]), so there's no access-control reason to filter
     * this down to just the acting member. Mirrors [SeriesService.listReviews], which already existed; this one
     * is new, needed for the Series/Season "everyone's reviews" list added alongside the anyone-can-edit change. */
    fun listReviews(seasonId: Uuid, actingMemberId: Uuid): List<SeasonReviewRow> {
        val season = seasonRepository.findById(seasonId) ?: throw NotFoundException("Season not found")
        requireClubSeriesForMember(season.seriesId, actingMemberId)
        return seasonRepository.listReviews(seasonId)
    }

    private fun requireClubSeriesAccess(seriesId: Uuid, actingMemberId: Uuid) =
        (seriesRepository.findById(seriesId) ?: throw NotFoundException("Series not found"))
            .also { clubService.requireMembership(it.clubId, actingMemberId) }

    private fun requireClubSeriesForMember(globalSeriesId: Uuid, actingMemberId: Uuid): SeriesRow =
        seriesRepository.findClubSeriesForMember(globalSeriesId, actingMemberId)
            ?: throw ForbiddenException("Not a member of a club following this series")
}
