package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.ClubRole
import br.com.gabryel.movieclub.db.ClubRole.MEMBER
import br.com.gabryel.movieclub.db.DisplayTitlePreference.ORIGINAL
import br.com.gabryel.movieclub.db.EntityType.MEETING
import br.com.gabryel.movieclub.db.repositories.EpisodeRepository
import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.MovieRepository
import br.com.gabryel.movieclub.db.repositories.SeriesRepository
import br.com.gabryel.movieclub.db.repositories.dto.ClubMembershipRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeRow
import br.com.gabryel.movieclub.db.repositories.dto.MeetingRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesRow
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.exception.ConflictException
import br.com.gabryel.movieclub.exception.ForbiddenException
import br.com.gabryel.movieclub.exception.NotFoundException
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import io.mockk.verifyOrder
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.time.Clock
import kotlin.uuid.Uuid

class MeetingServiceTest {
    private val meetingRepository = mockk<MeetingRepository>()
    private val movieRepository = mockk<MovieRepository>()
    private val episodeRepository = mockk<EpisodeRepository>()
    private val seriesRepository = mockk<SeriesRepository>()
    private val clubService = mockk<ClubService>()
    private val auditLogService = mockk<AuditLogService>(relaxed = true)
    private val meetingService = MeetingService(
        meetingRepository,
        movieRepository,
        episodeRepository,
        seriesRepository,
        clubService,
        auditLogService,
    )

    private val clubId = Uuid.random()
    private val memberId = Uuid.random()
    private val date = LocalDate(2026, 1, 5)

    @Test
    fun `createMeeting requires club membership`() {
        every { clubService.requireMembership(clubId, memberId) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { meetingService.createMeeting(clubId, memberId, date) }
        verify(exactly = 0) { meetingRepository.create(any(), any(), any()) }
    }

    @Test
    fun `createMeeting allows a null assigned member (empty slot)`() {
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        val expected = meeting(assignedMemberId = null)
        every { meetingRepository.create(clubId, date) } returns expected

        assertEquals(expected, meetingService.createMeeting(clubId, memberId, date))
    }

    @Test
    fun `createMeeting logs the meeting's creation`() {
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        val expected = meeting(assignedMemberId = null)
        every { meetingRepository.create(clubId, date) } returns expected

        meetingService.createMeeting(clubId, memberId, date)

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = MEETING,
                entityId = expected.id,
                field = "created",
                changedBy = memberId,
                subjectMemberId = null,
                newValue = mapOf("date" to date.toString(), "assignedMemberId" to null),
            )
        }
    }

    @Test
    fun `createMeeting validates the assigned member belongs to the club`() {
        val assignedId = Uuid.random()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.requireMembership(clubId, assignedId) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { meetingService.createMeeting(clubId, memberId, date, assignedId) }
        verify(exactly = 0) { meetingRepository.create(any(), any(), any()) }
    }

    @Test
    fun `getMeeting throws NotFoundException when missing`() {
        val meetingId = Uuid.random()
        every { meetingRepository.findById(meetingId) } returns null

        assertFailsWith<NotFoundException> { meetingService.getMeeting(meetingId, memberId) }
    }

    @Test
    fun `getMeeting composes the meeting with its movies, episodes, and everyone's reviews`() {
        val meetingRow = meeting()
        val movieRow = movie(meetingId = meetingRow.id)
        val episodeRow = EpisodeRow(id = Uuid.random(), seasonId = Uuid.random(), number = 1, title = "Pilot")
        val movieReview = MovieReviewRow(movieRow.globalMovieId, memberId, comment = "great")
        every { meetingRepository.findById(meetingRow.id) } returns meetingRow
        every { clubService.readScope(clubId, memberId) } returns memberScope()
        every { movieRepository.listByMeetings(listOf(meetingRow.id)) } returns listOf(movieRow)
        every { episodeRepository.listByMeetings(listOf(meetingRow.id)) } returns mapOf(meetingRow.id to listOf(episodeRow))
        val seriesRow = series()
        every { movieRepository.listReviewsByMovies(listOf(movieRow.globalMovieId)) } returns listOf(movieReview)
        every { episodeRepository.listReviewsByEpisodes(listOf(episodeRow.id)) } returns emptyList()
        every { episodeRepository.findSeriesImdbIds(listOf(episodeRow.id)) } returns mapOf(episodeRow.id to "tt0903747")
        every { seriesRepository.findByClubAndImdbIds(clubId, listOf("tt0903747")) } returns listOf(seriesRow)

        val result = meetingService.getMeeting(meetingRow.id, memberId)

        assertEquals(listOf(MeetingMoviePick(movieRow, listOf(movieReview))), result.movies)
        assertEquals(listOf(MeetingEpisodePick(episodeRow, emptyList(), seriesRow)), result.episodes)
    }

    @Test
    fun `getMeeting hides an opted-out reviewer, the assigned member, and watch links from an anonymous viewer`() {
        val optedIn = Uuid.random()
        val optedOut = Uuid.random()
        val meetingRow = meeting(assignedMemberId = memberId)
        val movieRow = movie(meetingId = meetingRow.id).copy(watchLink = "https://example.com/file")
        val visibleReview = MovieReviewRow(movieRow.globalMovieId, optedIn)
        val hiddenReview = MovieReviewRow(movieRow.globalMovieId, optedOut)
        every { meetingRepository.findById(meetingRow.id) } returns meetingRow
        every { clubService.readScope(clubId, null) } returns ReadScope(
            null,
            lazyOf(
                listOf(
                    ClubMembershipRow(clubId, optedIn, MEMBER, 0, Clock.System.now(), reviewsPublic = true),
                    ClubMembershipRow(clubId, optedOut, MEMBER, 1, Clock.System.now(), reviewsPublic = false),
                ),
            ),
        )
        every { movieRepository.listByMeetings(listOf(meetingRow.id)) } returns listOf(movieRow)
        every { episodeRepository.listByMeetings(listOf(meetingRow.id)) } returns emptyMap()
        every { movieRepository.listReviewsByMovies(listOf(movieRow.globalMovieId)) } returns listOf(visibleReview, hiddenReview)
        every { episodeRepository.listReviewsByEpisodes(emptyList()) } returns emptyList()
        every { episodeRepository.findSeriesImdbIds(emptyList()) } returns emptyMap()
        every { seriesRepository.findByClubAndImdbIds(clubId, emptyList()) } returns emptyList()

        val result = meetingService.getMeeting(meetingRow.id, viewerMemberId = null)

        assertEquals(null, result.assignedMemberId)
        assertEquals(listOf(visibleReview), result.movies.single().reviews)
        assertEquals(null, result.movies.single().movie.watchLink)
    }

    @Test
    fun `listMeetings composes every meeting with its own movies and episodes`() {
        val meetingA = meeting()
        val meetingB = meeting()
        val movieA = movie(meetingId = meetingA.id)
        every { clubService.readScope(clubId, memberId) } returns memberScope()
        every { meetingRepository.listByClub(clubId) } returns listOf(meetingA, meetingB)
        every { movieRepository.listByMeetings(listOf(meetingA.id, meetingB.id)) } returns listOf(movieA)
        every { episodeRepository.listByMeetings(listOf(meetingA.id, meetingB.id)) } returns emptyMap()
        every { movieRepository.listReviewsByMovies(listOf(movieA.globalMovieId)) } returns emptyList()
        every { episodeRepository.listReviewsByEpisodes(emptyList()) } returns emptyList()
        every { episodeRepository.findSeriesImdbIds(emptyList()) } returns emptyMap()
        every { seriesRepository.findByClubAndImdbIds(clubId, emptyList()) } returns emptyList()

        val result = meetingService.listMeetings(clubId, memberId)

        assertEquals(listOf(MeetingMoviePick(movieA, emptyList())), result.first { it.id == meetingA.id }.movies)
        assertEquals(emptyList(), result.first { it.id == meetingB.id }.movies)
    }

    @Test
    fun `listMeetings attributes each movie to its own meeting, not every meeting`() {
        // listByMeetings returns every movie across every meeting in one flat list -- grouping back by meetingId
        // must be exact, never leaking meetingA's movie under meetingB.
        val meetingA = meeting()
        val meetingB = meeting()
        val movieA = movie(meetingId = meetingA.id)
        val movieB = movie(meetingId = meetingB.id)
        every { clubService.readScope(clubId, memberId) } returns memberScope()
        every { meetingRepository.listByClub(clubId) } returns listOf(meetingA, meetingB)
        every { movieRepository.listByMeetings(listOf(meetingA.id, meetingB.id)) } returns listOf(movieA, movieB)
        every { episodeRepository.listByMeetings(listOf(meetingA.id, meetingB.id)) } returns emptyMap()
        every { movieRepository.listReviewsByMovies(listOf(movieA.globalMovieId, movieB.globalMovieId)) } returns emptyList()
        every { episodeRepository.listReviewsByEpisodes(emptyList()) } returns emptyList()
        every { episodeRepository.findSeriesImdbIds(emptyList()) } returns emptyMap()
        every { seriesRepository.findByClubAndImdbIds(clubId, emptyList()) } returns emptyList()

        val result = meetingService.listMeetings(clubId, memberId)

        assertEquals(listOf(movieA), result.first { it.id == meetingA.id }.movies.map { it.movie })
        assertEquals(listOf(movieB), result.first { it.id == meetingB.id }.movies.map { it.movie })
    }

    @Test
    fun `listMeetings attaches the same reviews to two picks of the same global movie`() {
        // A rewatch at a different meeting (or, now, the same member's pick in a different club) resolves to the
        // same review rows -- reviews are keyed per member per global movie, not per pick (see MovieRow.globalMovieId).
        val meetingA = meeting()
        val meetingB = meeting()
        val globalMovieId = Uuid.random()
        val movieA = movie(meetingId = meetingA.id, globalMovieId = globalMovieId)
        val movieB = movie(meetingId = meetingB.id, globalMovieId = globalMovieId)
        val review = MovieReviewRow(globalMovieId, memberId, comment = "still great the second time")
        every { clubService.readScope(clubId, memberId) } returns memberScope()
        every { meetingRepository.listByClub(clubId) } returns listOf(meetingA, meetingB)
        every { movieRepository.listByMeetings(listOf(meetingA.id, meetingB.id)) } returns listOf(movieA, movieB)
        every { episodeRepository.listByMeetings(listOf(meetingA.id, meetingB.id)) } returns emptyMap()
        every { movieRepository.listReviewsByMovies(listOf(globalMovieId)) } returns listOf(review)
        every { episodeRepository.listReviewsByEpisodes(emptyList()) } returns emptyList()
        every { episodeRepository.findSeriesImdbIds(emptyList()) } returns emptyMap()
        every { seriesRepository.findByClubAndImdbIds(clubId, emptyList()) } returns emptyList()

        val result = meetingService.listMeetings(clubId, memberId)

        assertEquals(listOf(review), result.first { it.id == meetingA.id }.movies.single().reviews)
        assertEquals(listOf(review), result.first { it.id == meetingB.id }.movies.single().reviews)
    }

    @Test
    fun `swapAssignments throws BadRequestException for meetings in different clubs`() {
        val meetingA = meeting()
        val meetingB = meeting(clubId = Uuid.random())
        every { meetingRepository.findById(meetingA.id) } returns meetingA
        every { meetingRepository.findById(meetingB.id) } returns meetingB
        every { clubService.requireMembership(any(), any()) } returns membership()

        assertFailsWith<BadRequestException> { meetingService.swapAssignments(meetingA.id, meetingB.id, memberId) }
    }

    @Test
    fun `swapAssignments exchanges assigned members`() {
        val memberA = Uuid.random()
        val memberB = Uuid.random()
        val meetingA = meeting(assignedMemberId = memberA)
        val meetingB = meeting(assignedMemberId = memberB)
        every { meetingRepository.findById(meetingA.id) } returns meetingA
        every { meetingRepository.findById(meetingB.id) } returns meetingB
        every { clubService.requireMembership(any(), any()) } returns membership()
        every {
            meetingRepository.updateAssignedMember(meetingA.id, memberB)
        } returns meetingA.copy(assignedMemberId = memberB)

        every {
            meetingRepository.updateAssignedMember(meetingB.id, memberA)
        } returns meetingB.copy(assignedMemberId = memberA)

        val (updatedA, updatedB) = meetingService.swapAssignments(meetingA.id, meetingB.id, memberId)

        assertEquals(memberB, updatedA.assignedMemberId)
        assertEquals(memberA, updatedB.assignedMemberId)
    }

    @Test
    fun `mergeMeetings moves movies and episodes, nulls assignment, and deletes the source meeting`() {
        val into = meeting(assignedMemberId = memberId)
        val from = meeting()
        val movie = movie(meetingId = from.id)
        val episode = EpisodeRow(Uuid.random(), Uuid.random(), 1)
        every { meetingRepository.findById(into.id) } returns into
        every { meetingRepository.findById(from.id) } returns from
        every { clubService.requireMembership(any(), any()) } returns membership()
        every { movieRepository.listByMeeting(from.id) } returns listOf(movie)
        every { movieRepository.listByMeeting(into.id) } returns listOf(movie(meetingId = into.id))
        every { episodeRepository.listByMeeting(from.id) } returns listOf(episode)
        every { episodeRepository.assignToMeeting(episode.id, into.id) } returns Unit
        every { episodeRepository.unassignFromMeeting(episode.id, from.id) } returns Unit
        every { movieRepository.updateMeeting(movie.id, into.id) } returns movie.copy(meetingId = into.id)
        every { meetingRepository.delete(from.id) } returns Unit
        every { meetingRepository.updateAssignedMember(into.id) } returns into.copy(assignedMemberId = null)

        val result = meetingService.mergeMeetings(into.id, from.id, memberId)

        assertEquals(null, result.assignedMemberId)
        verify { movieRepository.updateMeeting(movie.id, into.id) }
        verifyOrder {
            episodeRepository.assignToMeeting(episode.id, into.id)
            episodeRepository.unassignFromMeeting(episode.id, from.id)
            meetingRepository.delete(from.id)
        }
    }

    @Test
    fun `mergeMeetings changes nothing when both meetings have the same movie`() {
        val into = meeting()
        val from = meeting()
        val picked = movie(meetingId = into.id)
        every { meetingRepository.findById(into.id) } returns into
        every { meetingRepository.findById(from.id) } returns from
        every { clubService.requireMembership(any(), any()) } returns membership()
        every { movieRepository.listByMeeting(into.id) } returns listOf(picked)
        every { movieRepository.listByMeeting(from.id) } returns
            listOf(movie(meetingId = from.id), movie(meetingId = from.id, globalMovieId = picked.globalMovieId))

        assertFailsWith<ConflictException> { meetingService.mergeMeetings(into.id, from.id, memberId) }
        verify(exactly = 0) { movieRepository.updateMeeting(any(), any()) }
        verify(exactly = 0) { meetingRepository.delete(any()) }
    }

    @Test
    fun `deleteMeeting throws ConflictException when episodes remain`() {
        val meetingRow = meeting()
        every { meetingRepository.findById(meetingRow.id) } returns meetingRow
        every { clubService.requireMembership(any(), any()) } returns membership()
        every { movieRepository.listByMeeting(meetingRow.id) } returns emptyList()
        every { episodeRepository.listByMeeting(meetingRow.id) } returns listOf(EpisodeRow(Uuid.random(), Uuid.random(), 1))

        assertFailsWith<ConflictException> { meetingService.deleteMeeting(meetingRow.id, memberId) }
        verify(exactly = 0) { meetingRepository.delete(any()) }
    }

    @Test
    fun `deleteMeeting throws ConflictException when movies remain`() {
        val meetingRow = meeting()
        every { meetingRepository.findById(meetingRow.id) } returns meetingRow
        every { clubService.requireMembership(any(), any()) } returns membership()
        every { movieRepository.listByMeeting(meetingRow.id) } returns listOf(movie(meetingId = meetingRow.id))

        assertFailsWith<ConflictException> { meetingService.deleteMeeting(meetingRow.id, memberId) }
        verify(exactly = 0) { meetingRepository.delete(any()) }
    }

    @Test
    fun `deleteMeeting succeeds for an empty meeting`() {
        val meetingRow = meeting()
        every { meetingRepository.findById(meetingRow.id) } returns meetingRow
        every { clubService.requireMembership(any(), any()) } returns membership()
        every { movieRepository.listByMeeting(meetingRow.id) } returns emptyList()
        every { episodeRepository.listByMeeting(meetingRow.id) } returns emptyList()
        every { meetingRepository.delete(meetingRow.id) } returns Unit

        meetingService.deleteMeeting(meetingRow.id, memberId)

        verify { meetingRepository.delete(meetingRow.id) }
    }

    private fun meeting(
        id: Uuid = Uuid.random(),
        clubId: Uuid = this.clubId,
        date: LocalDate = this.date,
        assignedMemberId: Uuid? = null,
    ) = MeetingRow(id, clubId, date, assignedMemberId)

    private fun movie(
        id: Uuid = Uuid.random(),
        meetingId: Uuid,
        chosenById: Uuid = memberId,
        originalTitle: String = "A Movie",
        globalMovieId: Uuid = Uuid.random(),
    ) = MovieRow(
        id = id,
        globalMovieId = globalMovieId,
        meetingId = meetingId,
        chosenById = chosenById,
        imdbId = "tt0000000",
        originalTitle = originalTitle,
        translations = emptyList(),
        displayTitlePreference = ORIGINAL,
        createdAt = Clock.System.now(),
    )

    private fun membership(role: ClubRole = MEMBER) = ClubMembershipRow(clubId, memberId, role, 0, Clock.System.now())

    private fun memberScope() = ReadScope(memberId, lazyOf(emptyList()))

    private fun series(id: Uuid = Uuid.random(), globalSeriesId: Uuid = Uuid.random()) = SeriesRow(
        id = id,
        globalSeriesId = globalSeriesId,
        clubId = clubId,
        chosenById = memberId,
        imdbId = "tt0903747",
        originalTitle = "Breaking Bad",
        translations = emptyList(),
        displayTitlePreference = ORIGINAL,
        createdAt = Clock.System.now(),
    )
}
