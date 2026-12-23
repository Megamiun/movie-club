package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.DisplayTitlePreference.ORIGINAL
import br.com.gabryel.movieclub.db.repositories.ClubRepository
import br.com.gabryel.movieclub.db.repositories.MemberRepository
import br.com.gabryel.movieclub.db.repositories.dto.ClubRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.RegisteredMember
import br.com.gabryel.movieclub.exception.ForbiddenException
import io.mockk.every
import io.mockk.mockk
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.time.Clock
import kotlin.uuid.Uuid

class ProfileServiceTest {
    private val memberRepository = mockk<MemberRepository>()
    private val clubRepository = mockk<ClubRepository>()
    private val rankingService = mockk<RankingService>()
    private val profileService = ProfileService(memberRepository, clubRepository, rankingService)

    private val memberId = Uuid.random()
    private val viewerId = Uuid.random()
    private val sharedClub = ClubRow(Uuid.random(), "Shared", createdAt = Clock.System.now())
    private val otherClub = ClubRow(Uuid.random(), "Other", createdAt = Clock.System.now())
    private val member = RegisteredMember(memberId, "member@example.com", "Member", "member", "hash")

    @Test
    fun `getProfile shows the top four ranked movies of the first shared club`() {
        every { memberRepository.findById(memberId) } returns member
        every { clubRepository.listClubsForMember(viewerId) } returns listOf(sharedClub)
        every { clubRepository.listClubsForMember(memberId) } returns listOf(otherClub, sharedClub)
        val ranked = (0..5).map { RankedMovie(movieRow("Movie $it"), reviewRow(), it) }
        every { rankingService.listMovies(sharedClub.id, memberId, viewerId) } returns ranked

        val profile = profileService.getProfile(memberId, viewerId)

        assertEquals(sharedClub.id, profile.selectedClub.id)
        assertEquals(listOf("Movie 0", "Movie 1", "Movie 2", "Movie 3"), profile.favorites.map { it.movie.originalTitle })
    }

    @Test
    fun `getProfile leaves out movies the member has not ranked`() {
        every { memberRepository.findById(memberId) } returns member
        every { clubRepository.listClubsForMember(viewerId) } returns listOf(sharedClub)
        every { clubRepository.listClubsForMember(memberId) } returns listOf(sharedClub)
        val ranked = listOf(RankedMovie(movieRow("Ranked"), reviewRow(), 0), RankedMovie(movieRow("Unranked"), reviewRow()))
        every { rankingService.listMovies(sharedClub.id, memberId, viewerId) } returns ranked

        val profile = profileService.getProfile(memberId, viewerId)

        assertEquals(listOf("Ranked"), profile.favorites.map { it.movie.originalTitle })
    }

    @Test
    fun `getProfile uses the requested club when the member shares it`() {
        every { memberRepository.findById(memberId) } returns member
        every { clubRepository.listClubsForMember(viewerId) } returns listOf(sharedClub, otherClub)
        every { clubRepository.listClubsForMember(memberId) } returns listOf(sharedClub, otherClub)
        every { rankingService.listMovies(otherClub.id, memberId, viewerId) } returns emptyList()

        val profile = profileService.getProfile(memberId, viewerId, otherClub.id)

        assertEquals(otherClub.id, profile.selectedClub.id)
    }

    @Test
    fun `getProfile rejects a viewer who shares no club with the member`() {
        every { memberRepository.findById(memberId) } returns member
        every { clubRepository.listClubsForMember(viewerId) } returns listOf(otherClub)
        every { clubRepository.listClubsForMember(memberId) } returns listOf(sharedClub)

        assertFailsWith<ForbiddenException> { profileService.getProfile(memberId, viewerId) }
    }

    private fun movieRow(title: String) = MovieRow(
        id = Uuid.random(),
        globalMovieId = Uuid.random(),
        meetingId = Uuid.random(),
        chosenById = memberId,
        imdbId = "tt0000000",
        originalTitle = title,
        translations = emptyList(),
        displayTitlePreference = ORIGINAL,
        createdAt = Clock.System.now(),
    )

    private fun reviewRow() = br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow(
        Uuid.random(),
        memberId,
        qualityOptionId = Uuid.random(),
    )
}
