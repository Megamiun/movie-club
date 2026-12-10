package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.EntityType.MEETING
import br.com.gabryel.movieclub.db.repositories.EpisodeRepository
import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.MovieRepository
import br.com.gabryel.movieclub.db.repositories.SeriesRepository
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeRow
import br.com.gabryel.movieclub.db.repositories.dto.MeetingRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesRow
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.exception.ConflictException
import br.com.gabryel.movieclub.exception.NotFoundException
import kotlinx.datetime.LocalDate
import kotlin.uuid.Uuid

/** Pairs a pick with every member's review of it -- reviews are already club-visible elsewhere, so no need to
 * filter this down to just the acting member. */
data class MeetingMoviePick(val movie: MovieRow, val reviews: List<MovieReviewRow>)

/** [series] is the acting club's own pick of the episode's parent series (full row, not just a title), so the
 * meetings list can show as much about it as a movie pick. Null if the club doesn't follow that series. */
data class MeetingEpisodePick(val episode: EpisodeRow, val reviews: List<EpisodeReviewRow>, val series: SeriesRow?)

/** [listMeetings]/[getMeeting] compose the bare [MeetingRow] with its picks; the mutation endpoints
 * (postpone/swap/merge/delete) don't need this and keep returning a bare [MeetingRow]. */
data class MeetingWithPicks(
    val id: Uuid,
    val clubId: Uuid,
    val date: LocalDate,
    val assignedMemberId: Uuid? = null,
    val movies: List<MeetingMoviePick>,
    val episodes: List<MeetingEpisodePick>,
)

class MeetingService(
    private val meetingRepository: MeetingRepository,
    private val movieRepository: MovieRepository,
    private val episodeRepository: EpisodeRepository,
    private val seriesRepository: SeriesRepository,
    private val clubService: ClubService,
    private val auditLogService: AuditLogService,
) {
    fun createMeeting(clubId: Uuid, actingMemberId: Uuid, date: LocalDate, assignedMemberId: Uuid? = null): MeetingRow {
        clubService.requireMembership(clubId, actingMemberId)
        if (assignedMemberId != null)
            clubService.requireMembership(clubId, assignedMemberId)

        val meeting = meetingRepository.create(clubId, date, assignedMemberId)
        auditLogService.record(
            clubId = clubId,
            entityType = MEETING,
            entityId = meeting.id,
            field = "created",
            changedBy = actingMemberId,
            subjectMemberId = assignedMemberId,
            newValue = mapOf("date" to date.toString(), "assignedMemberId" to assignedMemberId?.toString()),
        )
        return meeting
    }

    fun listMeetings(clubId: Uuid, viewerMemberId: Uuid?, year: Int? = null): List<MeetingWithPicks> {
        val scope = clubService.readScope(clubId, viewerMemberId)
        return loadPicks(meetingRepository.listByClub(clubId, year)).map { it.visibleTo(scope) }
    }

    fun listYears(clubId: Uuid, viewerMemberId: Uuid?): List<Int> {
        clubService.readScope(clubId, viewerMemberId)
        return meetingRepository.listYears(clubId)
    }

    fun getMeeting(meetingId: Uuid, viewerMemberId: Uuid?): MeetingWithPicks {
        val meeting = meetingRepository.findById(meetingId) ?: throw NotFoundException("Meeting not found")
        val scope = clubService.readScope(meeting.clubId, viewerMemberId)
        return loadPicks(listOf(meeting)).single().visibleTo(scope)
    }

    /** Anonymous viewers see less, never something different: reviews of members who opted out are dropped and the
     * assigned member is hidden. Members get the meeting back unchanged. */
    private fun MeetingWithPicks.visibleTo(scope: ReadScope): MeetingWithPicks = copy(
        assignedMemberId = if (scope.isAnonymous) null else assignedMemberId,
        movies = movies.map { pick -> pick.copy(reviews = pick.reviews.filter { scope.canSeeReviewsOf(it.memberId) }) },
        episodes = episodes.map { pick -> pick.copy(reviews = pick.reviews.filter { scope.canSeeReviewsOf(it.memberId) }) },
    )

    fun postponeMeeting(meetingId: Uuid, actingMemberId: Uuid, newDate: LocalDate): MeetingRow {
        val meeting = requireMeetingAccess(meetingId, actingMemberId)
        return meetingRepository.updateDate(meeting.id, newDate)
    }

    fun swapAssignments(meetingIdA: Uuid, meetingIdB: Uuid, actingMemberId: Uuid): Pair<MeetingRow, MeetingRow> {
        val a = requireMeetingAccess(meetingIdA, actingMemberId)
        val b = requireMeetingAccess(meetingIdB, actingMemberId)

        if (a.clubId != b.clubId)
            throw BadRequestException("Meetings must belong to the same club")

        val updatedA = meetingRepository.updateAssignedMember(a.id, b.assignedMemberId)
        val updatedB = meetingRepository.updateAssignedMember(b.id, a.assignedMemberId)
        return updatedA to updatedB
    }

    fun mergeMeetings(intoMeetingId: Uuid, fromMeetingId: Uuid, actingMemberId: Uuid): MeetingRow {
        val into = requireMeetingAccess(intoMeetingId, actingMemberId)
        val from = requireMeetingAccess(fromMeetingId, actingMemberId)

        if (into.clubId != from.clubId)
            throw BadRequestException("Meetings must belong to the same club")

        movieRepository.listByMeeting(from.id).forEach {
            movieRepository.updateMeeting(it.id, into.id)
        }
        meetingRepository.delete(from.id)
        return meetingRepository.updateAssignedMember(into.id)
    }

    fun deleteMeeting(meetingId: Uuid, actingMemberId: Uuid) {
        val meeting = requireMeetingAccess(meetingId, actingMemberId)

        if (movieRepository.listByMeeting(meeting.id).isNotEmpty())
            throw ConflictException("Meeting still has movies")

        meetingRepository.delete(meeting.id)
    }

    private fun requireMeetingAccess(meetingId: Uuid, actingMemberId: Uuid): MeetingRow {
        val meeting = meetingRepository.findById(meetingId)
            ?: throw NotFoundException("Meeting not found")

        clubService.requireMembership(meeting.clubId, actingMemberId)
        return meeting
    }

    /** Batch-loads every pick (+ reviews, + each episode's parent series) for [meetings] in a fixed number of
     * queries instead of one-per-meeting-then-one-per-pick. Shared by [listMeetings] and [getMeeting]. */
    fun loadPicks(meetings: List<MeetingRow>): List<MeetingWithPicks> {
        if (meetings.isEmpty()) return emptyList()
        val meetingIds = meetings.map { it.id }

        val moviesByMeeting = movieRepository.listByMeetings(meetingIds).groupBy { it.meetingId }
        val allMovies = moviesByMeeting.values.flatten()
        // .distinct() matters: two picks in this batch (a rewatch, or the same movie in another club) can share a
        // globalMovieId -- reviews are keyed per member per global movie, not per pick.
        val globalMovieIds = allMovies.map { it.globalMovieId }.distinct()
        val movieReviewsByMovie = movieRepository.listReviewsByMovies(globalMovieIds).groupBy { it.movieId }

        val episodesByMeeting = episodeRepository.listByMeetings(meetingIds)
        val allEpisodes = episodesByMeeting.values.flatten()
        val episodeReviewsByEpisode = episodeRepository.listReviewsByEpisodes(allEpisodes.map { it.id }).groupBy { it.episodeId }
        val seriesImdbIdByEpisode = episodeRepository.findSeriesImdbIds(allEpisodes.map { it.id })
        // Every meeting here belongs to the same club -- safe to read off the first one.
        val clubId = meetings.first().clubId
        val seriesByImdbId = seriesRepository
            .findByClubAndImdbIds(clubId, seriesImdbIdByEpisode.values.distinct())
            .associateBy { it.imdbId }

        return meetings.map { meeting ->
            MeetingWithPicks(
                id = meeting.id,
                clubId = meeting.clubId,
                date = meeting.date,
                assignedMemberId = meeting.assignedMemberId,
                // Already release-date ordered by the repository; groupBy preserves that order, no re-sort needed.
                movies = moviesByMeeting[meeting.id].orEmpty().map {
                    MeetingMoviePick(it, movieReviewsByMovie[it.globalMovieId].orEmpty())
                },
                episodes = episodesByMeeting[meeting.id].orEmpty().map {
                    val series = seriesImdbIdByEpisode[it.id]?.let { imdbId -> seriesByImdbId[imdbId] }
                    MeetingEpisodePick(it, episodeReviewsByEpisode[it.id].orEmpty(), series)
                },
            )
        }
    }
}
