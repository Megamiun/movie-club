package br.com.gabryel.movieclub.service.wrapped

import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.dto.MeetingRow
import br.com.gabryel.movieclub.exception.ForbiddenException
import br.com.gabryel.movieclub.exception.NotFoundException
import br.com.gabryel.movieclub.service.ClubService
import br.com.gabryel.movieclub.service.MeetingService
import br.com.gabryel.movieclub.service.RankingService
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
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

    @Test
    fun `non-members are turned away before anything is loaded`() {
        every { clubService.requireMembership(clubId, memberId) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { service.listYears(clubId, memberId) }
        assertFailsWith<ForbiddenException> { service.getWrapped(clubId, memberId, 2026) }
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

        assertFailsWith<NotFoundException> { service.getWrapped(clubId, memberId, 2027) }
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

    private fun stubMeetings(vararg dates: LocalDate): List<MeetingRow> {
        val meetings = dates.map { MeetingRow(Uuid.random(), clubId, it) }
        every { clubService.requireMembership(clubId, memberId) } returns mockk()
        every { clubService.rotationOrder(clubId) } returns listOf(memberId, otherId)
        every { meetingRepository.listByClub(clubId) } returns meetings
        return meetings
    }
}
