package br.com.gabryel.movieclub.service.wrapped

import br.com.gabryel.movieclub.db.ClubRole.MEMBER
import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.dto.ClubMembershipRow
import br.com.gabryel.movieclub.db.repositories.dto.MeetingRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.RatingOptionRow
import br.com.gabryel.movieclub.exception.ForbiddenException
import br.com.gabryel.movieclub.exception.NotFoundException
import br.com.gabryel.movieclub.service.ClubService
import br.com.gabryel.movieclub.service.MeetingMoviePick
import br.com.gabryel.movieclub.service.MeetingService
import br.com.gabryel.movieclub.service.MeetingWithPicks
import br.com.gabryel.movieclub.service.RankingService
import br.com.gabryel.movieclub.service.RatingScaleWithOptions
import br.com.gabryel.movieclub.service.ReadScope
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.time.Clock
import kotlin.uuid.Uuid

class WrappedServiceTest {
    private val meetingRepository = mockk<MeetingRepository>()
    private val meetingService = mockk<MeetingService>()
    private val clubService = mockk<ClubService>()
    private val rankingService = mockk<RankingService>()
    private val service =
        WrappedService(meetingRepository, meetingService, clubService, rankingService) { LocalDate(2026, 12, 28) }

    private val clubId = Uuid.random()
    private val memberId = Uuid.random()
    private val otherId = Uuid.random()
    private val options = List(6) { RatingOptionRow(Uuid.random(), Uuid.random(), "$it", it, "#000000") }

    @Test
    fun `non-members are turned away before anything is loaded`() {
        every { clubService.readScope(clubId, memberId) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { service.listYears(clubId, memberId) }
        assertFailsWith<ForbiddenException> { service.getWrapped(clubId, memberId, 2026, memberId) }
        verify(exactly = 0) { meetingRepository.listByClub(any(), any()) }
    }

    @Test
    fun `a year opens the day after its last meeting`() {
        stubMeetings(LocalDate(2027, 1, 2), LocalDate(2026, 12, 27), LocalDate(2025, 5, 1))
        assertEquals(listOf(2026, 2025), service.listYears(clubId, memberId))

        stubMeetings(LocalDate(2026, 12, 28))
        assertEquals(emptyList(), service.listYears(clubId, memberId))
    }

    @Test
    fun `an unfinished year and an outsider's Wrapped are both not found`() {
        stubMeetings(LocalDate(2026, 12, 27), LocalDate(2027, 1, 2))

        assertFailsWith<NotFoundException> { service.getWrapped(clubId, memberId, 2027, memberId) }
        assertFailsWith<NotFoundException> { service.getWrapped(clubId, memberId, 2026, Uuid.random()) }
    }

    @Test
    fun `later years and episodes are never loaded`() {
        val meetings = stubMeetings(LocalDate(2025, 1, 1), LocalDate(2026, 1, 1), LocalDate(2027, 1, 1))
        every { meetingService.loadPicks(any(), any()) } returns emptyList()
        every { clubService.getRatingScales(clubId, memberId) } returns emptyList()
        every { rankingService.rankPicks(clubId, otherId, any(), any()) } returns emptyList()

        service.getWrapped(clubId, memberId, 2026, otherId)

        verify { meetingService.loadPicks(meetings.take(2), includeEpisodes = false) }
    }

    @Test
    fun `a guest can only open the Wrapped of a member with public reviews`() {
        stubMeetings(LocalDate(2026, 1, 1))
        stubGuest(memberships(otherIsPublic = false))
        every { meetingService.loadPicks(any(), any()) } returns emptyList()

        service.getWrapped(clubId, null, 2026, memberId)

        assertFailsWith<NotFoundException> { service.getWrapped(clubId, null, 2026, otherId) }
        assertEquals(listOf(2026), service.listYears(clubId, null))
    }

    @Test
    fun `a guest sees no years when nobody's reviews are public`() {
        stubMeetings(LocalDate(2026, 1, 1))
        stubGuest(memberships(memberIsPublic = false, otherIsPublic = false))

        assertEquals(emptyList(), service.listYears(clubId, null))
    }

    @Test
    fun `ratings of a member with private reviews never reach a guest`() {
        val meeting = stubMeetings(LocalDate(2026, 1, 1)).single()
        val picks = List(6) { splitPick() }
        every { meetingService.loadPicks(any(), any()) } returns
            listOf(MeetingWithPicks(meeting.id, clubId, meeting.date, movies = picks, episodes = emptyList()))

        stubGuest(memberships())
        val open = service.getWrapped(clubId, null, 2026, memberId)
        stubGuest(memberships(otherIsPublic = false))
        val private = service.getWrapped(clubId, null, 2026, memberId)

        assertEquals(listOf(otherId), open.companions.map { it.memberId })
        assertEquals(setOf(otherId), open.splits.map { it.companionId }.toSet())
        assertEquals(6, private.watched.size)
        assertEquals(emptyList(), private.companions)
        assertEquals(emptyList(), private.splits)
        assertEquals(null to null, private.hitMovieId to private.flopMovieId)
    }

    /** Picked by the member, who loved it, while the other one hated it. */
    private fun splitPick(): MeetingMoviePick {
        val movie = mockk<MovieRow>(relaxed = true) {
            every { id } returns Uuid.random()
            every { globalMovieId } returns Uuid.random()
            every { chosenById } returns memberId
        }
        return MeetingMoviePick(
            movie,
            listOf(memberId to 0, otherId to 5).map { (id, position) ->
                MovieReviewRow(movie.globalMovieId, id, qualityOptionId = options[position].id)
            },
        )
    }

    private fun stubGuest(memberships: List<ClubMembershipRow>) {
        every { clubService.readScope(clubId, null) } returns ReadScope(null, lazyOf(memberships))
        every { clubService.getRatingScales(clubId, null) } returns listOf(RatingScaleWithOptions(Uuid.random(), QUALITY, options))
        every { rankingService.rankPicks(clubId, any(), any(), any()) } returns emptyList()
    }

    private fun memberships(memberIsPublic: Boolean = true, otherIsPublic: Boolean = true) = listOf(
        ClubMembershipRow(clubId, memberId, MEMBER, 0, Clock.System.now(), reviewsPublic = memberIsPublic),
        ClubMembershipRow(clubId, otherId, MEMBER, 1, Clock.System.now(), reviewsPublic = otherIsPublic),
    )

    private fun stubMeetings(vararg dates: LocalDate): List<MeetingRow> {
        val meetings = dates.map { MeetingRow(Uuid.random(), clubId, it) }
        every { clubService.readScope(clubId, memberId) } returns ReadScope(memberId, lazyOf(memberships()))
        every { meetingRepository.listByClub(clubId) } returns meetings
        return meetings
    }
}
