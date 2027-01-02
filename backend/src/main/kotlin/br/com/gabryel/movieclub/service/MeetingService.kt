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
import br.com.gabryel.movieclub.service.MeetingPlacement.AFTER
import br.com.gabryel.movieclub.service.MeetingPlacement.BEFORE
import br.com.gabryel.movieclub.service.MeetingPlacement.SKIPPED
import br.com.gabryel.movieclub.service.MeetingPlacement.WITHIN
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.plus
import kotlin.uuid.Uuid

private const val MAX_GENERATION_SPAN_YEARS = 3
private const val MAX_DAY_OF_MONTH = 28
private const val MAX_GENERATED_MEETINGS = 200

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
) {
    /** Anonymous viewers see less, never something different: reviews of members who opted out are dropped and the
     * assigned member is hidden. Members get the meeting back unchanged. */
    fun visibleTo(scope: ReadScope): MeetingWithPicks = copy(
        assignedMemberId = if (scope.isAnonymous) null else assignedMemberId,
        movies = movies.map { pick ->
            pick.copy(
                movie = pick.movie.visibleTo(scope),
                reviews = pick.reviews.filter { scope.canSeeReviewsOf(it.memberId) },
            )
        },
        episodes = episodes.map { pick -> pick.copy(reviews = pick.reviews.filter { scope.canSeeReviewsOf(it.memberId) }) },
    )
}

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

    fun planMeetings(
        clubId: Uuid,
        actingMemberId: Uuid,
        from: LocalDate,
        to: LocalDate,
        frequency: RecurrenceFrequency,
        dayOfWeek: DayOfWeek?,
        dayOfMonth: Int?,
    ): MeetingPlan {
        clubService.requireAdmin(clubId, actingMemberId)
        if (to < from) throw BadRequestException("End date must be on or after the start date")
        if (from.plus(MAX_GENERATION_SPAN_YEARS, DateTimeUnit.YEAR) < to)
            throw BadRequestException("A generated period can span at most $MAX_GENERATION_SPAN_YEARS years")
        if (frequency == RecurrenceFrequency.WEEKLY && dayOfWeek == null)
            throw BadRequestException("Weekly meetings need a day of the week")
        if (frequency == RecurrenceFrequency.MONTHLY && (dayOfMonth == null || dayOfMonth !in 1..MAX_DAY_OF_MONTH))
            throw BadRequestException("Monthly meetings need a day of the month between 1 and $MAX_DAY_OF_MONTH")

        val rotation = clubService.rotationOrder(clubId)
        val all = meetingRepository.listByClub(clubId).sortedBy { it.date }
        val inPeriod = all.filter { it.date in from..to }
        val slotDates = MeetingScheduleGenerator.slots(from, to, frequency, dayOfWeek, dayOfMonth).toSet()
        val meetings = MeetingScheduleGenerator.plan(
            from,
            to,
            frequency,
            dayOfWeek,
            dayOfMonth,
            rotation,
            all.map { it.date to it.assignedMemberId },
        )
        if (meetings.size > MAX_GENERATED_MEETINGS)
            throw BadRequestException("A single run can create at most $MAX_GENERATED_MEETINGS meetings")

        val firstNew = meetings.firstOrNull()?.date ?: from
        val lastNew = meetings.lastOrNull()?.date ?: to
        val before = all.lastOrNull { it.date < firstNew }
        val after = all.firstOrNull { it.date > lastNew }
        val existing = buildList {
            if (before != null && before.date < from) add(ExistingMeeting(before.date, before.assignedMemberId, BEFORE))
            inPeriod.forEach {
                val placement = if (it.date in slotDates) SKIPPED else WITHIN
                add(ExistingMeeting(it.date, it.assignedMemberId, placement))
            }
            if (after != null && after.date > to) add(ExistingMeeting(after.date, after.assignedMemberId, AFTER))
        }
        return MeetingPlan(meetings, existing)
    }

    fun createMeetings(clubId: Uuid, actingMemberId: Uuid, entries: List<PlannedMeeting>): List<MeetingRow> {
        clubService.requireAdmin(clubId, actingMemberId)
        if (entries.isEmpty()) throw BadRequestException("No meetings to create")
        if (entries.size > MAX_GENERATED_MEETINGS)
            throw BadRequestException("A single run can create at most $MAX_GENERATED_MEETINGS meetings")
        if (entries.map { it.date }.toSet().size != entries.size)
            throw BadRequestException("Two meetings cannot share a date")
        entries.map { it.assignedMemberId }.toSet().forEach { clubService.requireMembership(clubId, it) }

        val taken = meetingRepository
            .listByClubInRange(clubId, entries.minOf { it.date }, entries.maxOf { it.date })
            .map { it.date }
            .toSet()
        val clash = entries.firstOrNull { it.date in taken }
        if (clash != null) throw ConflictException("A meeting already exists on ${clash.date}")

        val created = meetingRepository.createAll(clubId, entries.map { it.date to it.assignedMemberId })
        created.forEach { meeting ->
            auditLogService.record(
                clubId = clubId,
                entityType = MEETING,
                entityId = meeting.id,
                field = "created",
                changedBy = actingMemberId,
                subjectMemberId = meeting.assignedMemberId,
                newValue = mapOf("date" to meeting.date.toString(), "assignedMemberId" to meeting.assignedMemberId?.toString()),
            )
        }
        return created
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

        val movies = movieRepository.listByMeeting(from.id)
        val alreadyPicked = movieRepository.listByMeeting(into.id).map { it.globalMovieId }.toSet()
        val duplicate = movies.find { it.globalMovieId in alreadyPicked }
        if (duplicate != null)
            throw ConflictException("Both meetings have ${duplicate.originalTitle}. Remove it from one of them first")

        movies.forEach { movieRepository.updateMeeting(it.id, into.id) }
        episodeRepository.listByMeeting(from.id).forEach {
            episodeRepository.assignToMeeting(it.id, into.id)
            episodeRepository.unassignFromMeeting(it.id, from.id)
        }
        meetingRepository.delete(from.id)
        return meetingRepository.updateAssignedMember(into.id)
    }

    fun deleteMeeting(meetingId: Uuid, actingMemberId: Uuid) {
        val meeting = requireMeetingAccess(meetingId, actingMemberId)

        if (movieRepository.listByMeeting(meeting.id).isNotEmpty())
            throw ConflictException("Meeting still has movies")
        if (episodeRepository.listByMeeting(meeting.id).isNotEmpty())
            throw ConflictException("Meeting still has episodes")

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
    fun loadPicks(meetings: List<MeetingRow>, includeEpisodes: Boolean = true): List<MeetingWithPicks> {
        if (meetings.isEmpty()) return emptyList()
        val moviesByMeeting = loadMoviePicks(meetings)
        val episodesByMeeting = if (includeEpisodes) loadEpisodePicks(meetings) else emptyMap()

        return meetings.map { meeting ->
            MeetingWithPicks(
                id = meeting.id,
                clubId = meeting.clubId,
                date = meeting.date,
                assignedMemberId = meeting.assignedMemberId,
                movies = moviesByMeeting[meeting.id].orEmpty(),
                episodes = episodesByMeeting[meeting.id].orEmpty(),
            )
        }
    }

    private fun loadMoviePicks(meetings: List<MeetingRow>): Map<Uuid, List<MeetingMoviePick>> {
        val moviesByMeeting = movieRepository.listByMeetings(meetings.map { it.id }).groupBy { it.meetingId }
        val allMovies = moviesByMeeting.values.flatten()
        // .distinct() matters: two picks in this batch (a rewatch, or the same movie in another club) can share a
        // globalMovieId -- reviews are keyed per member per global movie, not per pick.
        val globalMovieIds = allMovies.map { it.globalMovieId }.distinct()
        val movieReviewsByMovie = movieRepository.listReviewsByMovies(globalMovieIds).groupBy { it.movieId }

        // Already release-date ordered by the repository; groupBy preserves that order, no re-sort needed.
        return moviesByMeeting.mapValues { (_, movies) ->
            movies.map { MeetingMoviePick(it, movieReviewsByMovie[it.globalMovieId].orEmpty()) }
        }
    }

    private fun loadEpisodePicks(meetings: List<MeetingRow>): Map<Uuid, List<MeetingEpisodePick>> {
        val episodesByMeeting = episodeRepository.listByMeetings(meetings.map { it.id })
        val allEpisodes = episodesByMeeting.values.flatten()
        val episodeReviewsByEpisode = episodeRepository.listReviewsByEpisodes(allEpisodes.map { it.id }).groupBy { it.episodeId }
        val seriesImdbIdByEpisode = episodeRepository.findSeriesImdbIds(allEpisodes.map { it.id })
        // Every meeting here belongs to the same club -- safe to read off the first one.
        val clubId = meetings.first().clubId
        val seriesByImdbId = seriesRepository
            .findByClubAndImdbIds(clubId, seriesImdbIdByEpisode.values.distinct())
            .associateBy { it.imdbId }

        return episodesByMeeting.mapValues { (_, episodes) ->
            episodes.map {
                val series = seriesImdbIdByEpisode[it.id]?.let { imdbId -> seriesByImdbId[imdbId] }
                MeetingEpisodePick(it, episodeReviewsByEpisode[it.id].orEmpty(), series)
            }
        }
    }
}
