package br.com.gabryel.movieclub.db.repositories.exposed

import br.com.gabryel.movieclub.db.repositories.EpisodeRepository
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeSearchRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeSearchSeriesTitle
import br.com.gabryel.movieclub.db.repositories.dto.RefreshCandidateRow
import br.com.gabryel.movieclub.db.repositories.dto.TmdbEpisodeMetadata
import br.com.gabryel.movieclub.db.tables.ClubSeries
import br.com.gabryel.movieclub.db.tables.Episodes
import br.com.gabryel.movieclub.db.tables.MeetingEpisodes
import br.com.gabryel.movieclub.db.tables.Meetings
import br.com.gabryel.movieclub.db.tables.MemberEpisodeReviews
import br.com.gabryel.movieclub.db.tables.People
import br.com.gabryel.movieclub.db.tables.Seasons
import br.com.gabryel.movieclub.db.tables.Series
import kotlinx.datetime.LocalDate
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.SortOrder.ASC
import org.jetbrains.exposed.v1.core.SortOrder.DESC
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.greater
import org.jetbrains.exposed.v1.core.greaterEq
import org.jetbrains.exposed.v1.core.inList
import org.jetbrains.exposed.v1.core.innerJoin
import org.jetbrains.exposed.v1.core.isNotNull
import org.jetbrains.exposed.v1.core.isNull
import org.jetbrains.exposed.v1.core.leftJoin
import org.jetbrains.exposed.v1.core.less
import org.jetbrains.exposed.v1.core.like
import org.jetbrains.exposed.v1.core.lowerCase
import org.jetbrains.exposed.v1.core.neq
import org.jetbrains.exposed.v1.core.or
import org.jetbrains.exposed.v1.core.statements.UpdateBuilder
import org.jetbrains.exposed.v1.jdbc.batchInsert
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.transactions.transaction
import org.jetbrains.exposed.v1.jdbc.update
import org.jetbrains.exposed.v1.jdbc.upsert
import kotlin.time.Clock
import kotlin.time.Instant
import kotlin.uuid.Uuid

private const val SPECIALS_SEASON = 0

class ExposedEpisodeRepository : EpisodeRepository {
    override fun create(seasonId: Uuid, number: Int, title: String?): EpisodeRow = transaction {
        val existing = joined()
            .selectAll()
            .where { (Episodes.seasonId eq seasonId) and (Episodes.number eq number) }
            .map(::toRow)
            .singleOrNull()
        existing ?: run {
            val result = Episodes.insert {
                it[Episodes.seasonId] = seasonId
                it[Episodes.number] = number
                it[Episodes.title] = title
            }
            toRow(result.resultedValues!!.single())
        }
    }

    override fun findById(id: Uuid): EpisodeRow? = transaction {
        joined()
            .selectAll()
            .where { Episodes.id eq id }
            .map(::toRow)
            .singleOrNull()
    }

    override fun findByIds(ids: List<Uuid>): List<EpisodeRow> {
        if (ids.isEmpty()) return emptyList()
        return transaction {
            joined()
                .selectAll()
                .where { Episodes.id inList ids }
                .map(::toRow)
        }
    }

    override fun listBySeason(seasonId: Uuid): List<EpisodeRow> = transaction {
        joined()
            .selectAll()
            .where { Episodes.seasonId eq seasonId }
            .orderBy(Episodes.number to ASC)
            .map(::toRow)
    }

    // One series at a time, each in season and episode order. Air dates can disagree with the numbering.
    override fun listByMeeting(meetingId: Uuid): List<EpisodeRow> = transaction {
        (MeetingEpisodes innerJoin Episodes)
            .leftJoin(Seasons)
            .leftJoin(People)
            .selectAll()
            .where { MeetingEpisodes.meetingId eq meetingId }
            .orderBy(Seasons.seriesId to ASC)
            .orderBy(Seasons.number to ASC)
            .orderBy(Episodes.number to ASC)
            .map(::toRow)
    }

    /** Batched [listByMeeting]; ordering before the per-meeting `groupBy` is enough, same as
     * [ExposedMovieRepository.listByMeetings]. */
    override fun listByMeetings(meetingIds: List<Uuid>): Map<Uuid, List<EpisodeRow>> {
        if (meetingIds.isEmpty()) return emptyMap()
        return transaction {
            (MeetingEpisodes innerJoin Episodes)
                .leftJoin(Seasons)
                .leftJoin(People)
                .selectAll()
                .where { MeetingEpisodes.meetingId inList meetingIds }
                .orderBy(Seasons.seriesId to ASC)
                .orderBy(Seasons.number to ASC)
                .orderBy(Episodes.number to ASC)
                .groupBy({ it[MeetingEpisodes.meetingId].value }, ::toRow)
        }
    }

    /** Earliest (season, episode number) episode of [globalSeriesId] not yet scheduled by [clubId] -- scans every
     * known episode rather than last-scheduled-plus-one, so a gap (skipped or out-of-order episode) isn't missed.
     * Specials come last. */
    override fun findNextUnscheduled(clubId: Uuid, globalSeriesId: Uuid): EpisodeRow? = transaction {
        val scheduledEpisodeIds = (MeetingEpisodes innerJoin Meetings)
            .selectAll()
            .where { Meetings.clubId eq clubId }
            .map { it[MeetingEpisodes.episodeId].value }
            .toSet()

        (Seasons innerJoin Episodes).leftJoin(People)
            .selectAll()
            .where { Seasons.seriesId eq globalSeriesId }
            .orderBy((Seasons.number eq SPECIALS_SEASON) to ASC, Seasons.number to ASC, Episodes.number to ASC)
            .map(::toRow)
            .firstOrNull { it.id !in scheduledEpisodeIds }
    }

    override fun listUnderwaySeriesIds(clubId: Uuid): List<Uuid> = transaction {
        val scheduled = (MeetingEpisodes innerJoin Meetings)
            .innerJoin(Episodes, { MeetingEpisodes.episodeId }, { Episodes.id })
            .innerJoin(Seasons, { Episodes.seasonId }, { Seasons.id })
            .select(Seasons.seriesId, Episodes.id)
            .where { Meetings.clubId eq clubId }
            .orderBy(Meetings.date to DESC)
            .map { it[Seasons.seriesId].value to it[Episodes.id].value }

        val startedIds = scheduled.map { it.first }.distinct()
        if (startedIds.isEmpty()) return@transaction emptyList()

        val scheduledEpisodeIds = scheduled.map { it.second }.toSet()
        val unfinishedIds = (Seasons innerJoin Episodes)
            .select(Seasons.seriesId, Episodes.id)
            .where { (Seasons.seriesId inList startedIds) and (Seasons.number neq SPECIALS_SEASON) }
            .filter { it[Episodes.id].value !in scheduledEpisodeIds }
            .map { it[Seasons.seriesId].value }
            .toSet()
        startedIds.filter { it in unfinishedIds }
    }

    override fun findSeriesImdbId(episodeId: Uuid): String? = transaction {
        Series
            .innerJoin(Seasons, { Series.id }, { Seasons.seriesId })
            .innerJoin(Episodes, { Seasons.id }, { Episodes.seasonId })
            .selectAll()
            .where { Episodes.id eq episodeId }
            .map { it[Series.imdbId] }
            .singleOrNull()
    }

    override fun findSeriesImdbIds(episodeIds: List<Uuid>): Map<Uuid, String> {
        if (episodeIds.isEmpty()) return emptyMap()
        return transaction {
            Series
                .innerJoin(Seasons, { Series.id }, { Seasons.seriesId })
                .innerJoin(Episodes, { Seasons.id }, { Episodes.seasonId })
                .selectAll()
                .where { Episodes.id inList episodeIds }
                .associate { it[Episodes.id].value to it[Series.imdbId] }
        }
    }

    override fun assignToMeeting(episodeId: Uuid, meetingId: Uuid) {
        transaction {
            val alreadyAssigned = MeetingEpisodes
                .selectAll()
                .where { (MeetingEpisodes.meetingId eq meetingId) and (MeetingEpisodes.episodeId eq episodeId) }
                .any()
            if (!alreadyAssigned) {
                MeetingEpisodes.insert {
                    it[MeetingEpisodes.meetingId] = meetingId
                    it[MeetingEpisodes.episodeId] = episodeId
                    it[MeetingEpisodes.createdAt] = Clock.System.now()
                }
            }
        }
    }

    override fun assignToMeetings(episodeIdsByMeeting: Map<Uuid, List<Uuid>>): Map<Uuid, List<Uuid>> {
        if (episodeIdsByMeeting.isEmpty()) return emptyMap()
        return transaction {
            val present = MeetingEpisodes
                .select(MeetingEpisodes.meetingId, MeetingEpisodes.episodeId)
                .where { MeetingEpisodes.meetingId inList episodeIdsByMeeting.keys }
                .groupBy({ it[MeetingEpisodes.meetingId].value }, { it[MeetingEpisodes.episodeId].value })
            val missing = episodeIdsByMeeting
                .mapValues { (meetingId, episodeIds) -> episodeIds.distinct() - present[meetingId].orEmpty().toSet() }
                .filterValues { it.isNotEmpty() }

            val now = Clock.System.now()
            val rows = missing.flatMap { (meetingId, episodeIds) -> episodeIds.map { meetingId to it } }
            MeetingEpisodes.batchInsert(rows, ignore = true, shouldReturnGeneratedValues = false) { (meetingId, episodeId) ->
                this[MeetingEpisodes.meetingId] = meetingId
                this[MeetingEpisodes.episodeId] = episodeId
                this[MeetingEpisodes.createdAt] = now
            }
            missing
        }
    }

    override fun unassignFromMeeting(episodeId: Uuid, meetingId: Uuid) {
        transaction {
            MeetingEpisodes.deleteWhere {
                (MeetingEpisodes.meetingId eq meetingId) and (MeetingEpisodes.episodeId eq episodeId)
            }
        }
    }

    override fun updateTmdbMetadata(episodeId: Uuid, metadata: TmdbEpisodeMetadata, mediaItemId: Uuid?): EpisodeRow = transaction {
        Episodes.update({ Episodes.id eq episodeId }) {
            it.applyTmdbMetadata(metadata, mediaItemId)
        }
        findById(episodeId)!!
    }

    override fun findIdByMediaItemId(mediaItemId: Uuid): Uuid? = transaction {
        Episodes.selectAll()
            .where { Episodes.mediaItemId eq mediaItemId }
            .map { it[Episodes.id].value }
            .singleOrNull()
    }

    /** Same prioritization as `ExposedMovieRepository.findRefreshCandidates`, `airDate` standing in for `releaseDate`. */
    override fun findRefreshCandidates(
        limit: Int,
        today: LocalDate,
        staleBefore: Instant,
        recentReleaseSince: LocalDate,
    ): List<RefreshCandidateRow> = transaction {
        Episodes.selectAll()
            .where {
                Episodes.metadataFetchedAt.isNull() or
                    (Episodes.airDate greaterEq recentReleaseSince) or
                    (Episodes.metadataFetchedAt less staleBefore)
            }
            .orderBy(
                (Episodes.airDate.isNotNull() and (Episodes.airDate greater today)) to SortOrder.ASC,
                Episodes.imdbRating.isNull() to SortOrder.DESC,
                Episodes.metadataFetchedAt to SortOrder.ASC_NULLS_FIRST,
            )
            .limit(limit)
            .map {
                RefreshCandidateRow(
                    id = it[Episodes.id].value,
                    // A null imdb_id (not yet resolved) falls back to "" rather than making RefreshCandidateRow's
                    // imdbId nullable for every other type -- MetadataRefreshJob dispatches Episode by id, not this.
                    imdbId = it[Episodes.imdbId].orEmpty(),
                    imdbRating = it[Episodes.imdbRating],
                    metadataFetchedAt = it[Episodes.metadataFetchedAt],
                    isUnreleased = it[Episodes.airDate]?.let { date -> date > today } ?: false,
                )
            }
    }

    override fun count(): Long = transaction { Episodes.selectAll().count() }

    override fun upsertReview(
        episodeId: Uuid,
        memberId: Uuid,
        qualityOptionId: Uuid?,
        sentimentOptionId: Uuid?,
        comment: String?,
    ): EpisodeReviewRow = transaction {
        val exists = findReview(episodeId, memberId) != null
        if (exists) {
            MemberEpisodeReviews.update({
                (MemberEpisodeReviews.episodeId eq episodeId) and (MemberEpisodeReviews.memberId eq memberId)
            }) {
                it[MemberEpisodeReviews.qualityOptionId] = qualityOptionId
                it[MemberEpisodeReviews.sentimentOptionId] = sentimentOptionId
                it[MemberEpisodeReviews.comment] = comment
            }
        } else {
            MemberEpisodeReviews.insert {
                it[MemberEpisodeReviews.episodeId] = episodeId
                it[MemberEpisodeReviews.memberId] = memberId
                it[MemberEpisodeReviews.qualityOptionId] = qualityOptionId
                it[MemberEpisodeReviews.sentimentOptionId] = sentimentOptionId
                it[MemberEpisodeReviews.comment] = comment
            }
        }
        findReview(episodeId, memberId)!!
    }

    /** Atomic upsert, not check-then-act -- see [ExposedMovieRepository.updateReviewQuality] for why: this and
     * [updateReviewSentiment] fire as two independent, unsequenced requests that could otherwise race on insert. */
    override fun updateReviewQuality(episodeId: Uuid, memberId: Uuid, qualityOptionId: Uuid?): EpisodeReviewRow = transaction {
        MemberEpisodeReviews.upsert(
            MemberEpisodeReviews.episodeId,
            MemberEpisodeReviews.memberId,
            onUpdate = { it[MemberEpisodeReviews.qualityOptionId] = qualityOptionId },
        ) {
            it[MemberEpisodeReviews.episodeId] = episodeId
            it[MemberEpisodeReviews.memberId] = memberId
            it[MemberEpisodeReviews.qualityOptionId] = qualityOptionId
        }
        findReview(episodeId, memberId)!!
    }

    /** Same as [updateReviewQuality], for [sentimentOptionId] instead. */
    override fun updateReviewSentiment(episodeId: Uuid, memberId: Uuid, sentimentOptionId: Uuid?): EpisodeReviewRow = transaction {
        MemberEpisodeReviews.upsert(
            MemberEpisodeReviews.episodeId,
            MemberEpisodeReviews.memberId,
            onUpdate = { it[MemberEpisodeReviews.sentimentOptionId] = sentimentOptionId },
        ) {
            it[MemberEpisodeReviews.episodeId] = episodeId
            it[MemberEpisodeReviews.memberId] = memberId
            it[MemberEpisodeReviews.sentimentOptionId] = sentimentOptionId
        }
        findReview(episodeId, memberId)!!
    }

    override fun findReview(episodeId: Uuid, memberId: Uuid): EpisodeReviewRow? = transaction {
        MemberEpisodeReviews
            .selectAll()
            .where { (MemberEpisodeReviews.episodeId eq episodeId) and (MemberEpisodeReviews.memberId eq memberId) }
            .map(::toReviewRow)
            .singleOrNull()
    }

    override fun listReviews(episodeId: Uuid): List<EpisodeReviewRow> = transaction {
        MemberEpisodeReviews
            .selectAll()
            .where { MemberEpisodeReviews.episodeId eq episodeId }
            .map(::toReviewRow)
    }

    override fun listReviewsByEpisodes(episodeIds: List<Uuid>): List<EpisodeReviewRow> {
        if (episodeIds.isEmpty()) return emptyList()
        return transaction {
            MemberEpisodeReviews
                .selectAll()
                .where { MemberEpisodeReviews.episodeId inList episodeIds }
                .map(::toReviewRow)
        }
    }

    override fun reassignRatingOption(oldOptionId: Uuid, newOptionId: Uuid): Unit = transaction {
        MemberEpisodeReviews.update({ MemberEpisodeReviews.qualityOptionId eq oldOptionId }) {
            it[MemberEpisodeReviews.qualityOptionId] = newOptionId
        }
        MemberEpisodeReviews.update({ MemberEpisodeReviews.sentimentOptionId eq oldOptionId }) {
            it[MemberEpisodeReviews.sentimentOptionId] = newOptionId
        }
    }

    private fun joined() = Episodes.leftJoin(People)

    private fun toRow(row: ResultRow) = EpisodeRow(
        id = row[Episodes.id].value,
        seasonId = row[Episodes.seasonId].value,
        number = row[Episodes.number],
        title = row[Episodes.title],
        airDate = row[Episodes.airDate],
        overview = row[Episodes.overview],
        runtimeMinutes = row[Episodes.runtimeMinutes],
        director = row.getOrNull(People.name),
        directorImdbId = row.getOrNull(People.imdbId),
        imdbId = row[Episodes.imdbId],
        imdbRating = row[Episodes.imdbRating],
        metadataFetchedAt = row[Episodes.metadataFetchedAt],
        mediaItemId = row[Episodes.mediaItemId]?.value,
    )

    private fun toReviewRow(row: ResultRow) = EpisodeReviewRow(
        episodeId = row[MemberEpisodeReviews.episodeId].value,
        memberId = row[MemberEpisodeReviews.memberId].value,
        qualityOptionId = row[MemberEpisodeReviews.qualityOptionId]?.value,
        sentimentOptionId = row[MemberEpisodeReviews.sentimentOptionId]?.value,
        comment = row[MemberEpisodeReviews.comment],
    )
}

private fun UpdateBuilder<*>.applyTmdbMetadata(metadata: TmdbEpisodeMetadata, mediaItemId: Uuid?) {
    this[Episodes.airDate] = metadata.airDate
    this[Episodes.overview] = metadata.overview
    this[Episodes.runtimeMinutes] = metadata.runtimeMinutes
    this[Episodes.directorPersonId] = metadata.directorPersonId
    this[Episodes.imdbId] = metadata.imdbId
    this[Episodes.imdbRating] = metadata.imdbRating
    this[Episodes.metadataFetchedAt] = metadata.metadataFetchedAt
    this[Episodes.mediaItemId] = mediaItemId
}
