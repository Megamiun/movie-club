package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.ClubRole.MEMBER
import br.com.gabryel.movieclub.db.DisplayTitlePreference.ORIGINAL
import br.com.gabryel.movieclub.db.MediaItemType.MOVIE
import br.com.gabryel.movieclub.db.repositories.ClubRepository
import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.MemberRepository
import br.com.gabryel.movieclub.db.repositories.RatingScaleRepository
import br.com.gabryel.movieclub.db.repositories.dto.ClubMembershipRow
import br.com.gabryel.movieclub.db.repositories.dto.ClubRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeRow
import br.com.gabryel.movieclub.db.repositories.dto.MeetingRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.RegisteredMember
import br.com.gabryel.movieclub.db.repositories.dto.SeriesRow
import br.com.gabryel.movieclub.db.repositories.dto.WatchlistEntryRow
import br.com.gabryel.movieclub.exception.NotFoundException
import io.mockk.coEvery
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.runBlocking
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.time.Clock
import kotlin.uuid.Uuid

class PublicClubServiceTest {
    private val clubService = mockk<ClubService>()
    private val clubRepository = mockk<ClubRepository>()
    private val memberRepository = mockk<MemberRepository>()
    private val meetingRepository = mockk<MeetingRepository>()
    private val meetingService = mockk<MeetingService>()
    private val watchlistService = mockk<WatchlistService>()
    private val ratingScaleRepository = mockk<RatingScaleRepository>()
    private val publicClubService = PublicClubService(
        clubService,
        clubRepository,
        memberRepository,
        meetingRepository,
        meetingService,
        watchlistService,
        ratingScaleRepository,
    )

    private val clubId = Uuid.random()
    private val chooser = Uuid.random()
    private val reviewer = Uuid.random()
    private val meetingId = Uuid.random()

    @Test
    fun `listPublicMeetings propagates NotFoundException when the club isn't publicly viewable`() {
        every { clubService.requirePubliclyViewable(clubId) } throws NotFoundException("Club not found")

        assertFailsWith<NotFoundException> { publicClubService.listPublicMeetings(clubId) }
    }

    @Test
    fun `listPublicMeetings keeps a movie pick visible but hides chooser attribution when they opted reviews out`() {
        every { clubService.requirePubliclyViewable(clubId) } returns clubRow()
        every { clubRepository.listMembers(clubId) } returns listOf(membership(chooser, reviewsPublic = false))
        val pick = MeetingMoviePick(movie(chosenById = chooser), emptyList())
        every { meetingRepository.listByClub(clubId) } returns listOf(meeting())
        every { meetingService.loadPicks(listOf(meeting())) } returns listOf(withPicks(movies = listOf(pick)))

        val result = publicClubService.listPublicMeetings(clubId)

        // The pick itself is never hidden -- only the chooser's own identity, which never makes it into `members`
        // (so the frontend's `PublicMember` lookup for `movie.chosenById` comes back empty / unattributed).
        assertEquals(pick.movie, result.meetings.single().movies.single().movie)
        assertEquals(emptyList(), result.members)
    }

    @Test
    fun `listPublicMeetings keeps a visible pick but drops a non-chooser reviewer who opted out`() {
        every { clubService.requirePubliclyViewable(clubId) } returns clubRow()
        every { clubRepository.listMembers(clubId) } returns listOf(
            membership(chooser, reviewsPublic = true),
            membership(reviewer, reviewsPublic = false),
        )
        val visibleReview = MovieReviewRow(movieId = Uuid.random(), memberId = chooser)
        val hiddenReview = MovieReviewRow(movieId = Uuid.random(), memberId = reviewer)
        val pick = MeetingMoviePick(movie(chosenById = chooser), listOf(visibleReview, hiddenReview))
        every { meetingRepository.listByClub(clubId) } returns listOf(meeting())
        every { meetingService.loadPicks(listOf(meeting())) } returns listOf(withPicks(movies = listOf(pick)))
        every { memberRepository.findById(chooser) } returns registeredMember(chooser)

        val result = publicClubService.listPublicMeetings(clubId)

        assertEquals(listOf(visibleReview), result.meetings.single().movies.single().reviews)
    }

    @Test
    fun `listPublicMeetings keeps an episode pick with no linked series, filtering only its reviews`() {
        every { clubService.requirePubliclyViewable(clubId) } returns clubRow()
        every { clubRepository.listMembers(clubId) } returns listOf(membership(reviewer, reviewsPublic = false))
        val hiddenReview = EpisodeReviewRow(episodeId = Uuid.random(), memberId = reviewer)
        val pick = MeetingEpisodePick(episode(), listOf(hiddenReview), series = null)
        every { meetingRepository.listByClub(clubId) } returns listOf(meeting())
        every { meetingService.loadPicks(listOf(meeting())) } returns listOf(withPicks(episodes = listOf(pick)))

        val result = publicClubService.listPublicMeetings(clubId)

        val resultPick = result.meetings.single().episodes.single()
        assertEquals(emptyList(), resultPick.reviews)
        assertEquals(pick.episode, resultPick.episode)
    }

    @Test
    fun `listPublicMeetings keeps an episode pick visible but hides series-chooser attribution when they opted reviews out`() {
        every { clubService.requirePubliclyViewable(clubId) } returns clubRow()
        every { clubRepository.listMembers(clubId) } returns listOf(membership(chooser, reviewsPublic = false))
        val pick = MeetingEpisodePick(episode(), emptyList(), series = series(chosenById = chooser))
        every { meetingRepository.listByClub(clubId) } returns listOf(meeting())
        every { meetingService.loadPicks(listOf(meeting())) } returns listOf(withPicks(episodes = listOf(pick)))

        val result = publicClubService.listPublicMeetings(clubId)

        assertEquals(pick.series, result.meetings.single().episodes.single().series)
        assertEquals(emptyList(), result.members)
    }

    @Test
    fun `listPublicMeetings drops the meeting's own assignedMemberId`() {
        every { clubService.requirePubliclyViewable(clubId) } returns clubRow()
        every { clubRepository.listMembers(clubId) } returns emptyList()
        every { meetingRepository.listByClub(clubId) } returns listOf(meeting())
        every { meetingService.loadPicks(listOf(meeting())) } returns
            listOf(withPicks().copy(assignedMemberId = chooser))

        val result = publicClubService.listPublicMeetings(clubId)

        assertEquals(null, result.meetings.single().assignedMemberId)
    }

    @Test
    fun `listPublicWatchlist only includes members who opted their watchlist in`() {
        val optedIn = Uuid.random()
        val optedOut = Uuid.random()
        every { clubService.requirePubliclyViewable(clubId) } returns clubRow()
        every { clubRepository.listMembers(clubId) } returns listOf(
            membership(optedIn, watchlistPublic = true),
            membership(optedOut, watchlistPublic = false),
        )
        val entry = watchlistEntry(memberId = optedIn)
        coEvery { watchlistService.listPublicEntries(clubId, setOf(optedIn)) } returns listOf(entry)
        every { memberRepository.findById(optedIn) } returns registeredMember(optedIn)

        val result = runBlocking { publicClubService.listPublicWatchlist(clubId) }

        assertEquals(listOf(entry), result.entries)
        assertEquals(listOf(optedIn), result.members.map { it.id })
    }

    private fun clubRow(isPubliclyViewable: Boolean = true) =
        ClubRow(clubId, "Movie Club", createdAt = Clock.System.now(), isPubliclyViewable = isPubliclyViewable)

    private fun membership(
        memberId: Uuid,
        reviewsPublic: Boolean = false,
        watchlistPublic: Boolean = false,
    ) = ClubMembershipRow(clubId, memberId, MEMBER, 0, Clock.System.now(), reviewsPublic = reviewsPublic, watchlistPublic = watchlistPublic)

    private fun registeredMember(id: Uuid) = RegisteredMember(id, "member@example.com", "Member Name", "member_name", "hash")

    private fun meeting() = MeetingRow(meetingId, clubId, LocalDate(2026, 1, 5))

    private fun withPicks(
        movies: List<MeetingMoviePick> = emptyList(),
        episodes: List<MeetingEpisodePick> = emptyList(),
    ) = MeetingWithPicks(meetingId, clubId, LocalDate(2026, 1, 5), movies = movies, episodes = episodes)

    private fun movie(chosenById: Uuid) = MovieRow(
        id = Uuid.random(),
        globalMovieId = Uuid.random(),
        meetingId = meetingId,
        chosenById = chosenById,
        imdbId = "tt0000000",
        originalTitle = "A Movie",
        translations = emptyList(),
        displayTitlePreference = ORIGINAL,
        createdAt = Clock.System.now(),
    )

    private fun episode() = EpisodeRow(id = Uuid.random(), seasonId = Uuid.random(), number = 1, title = "Pilot")

    private fun series(chosenById: Uuid) = SeriesRow(
        id = Uuid.random(),
        globalSeriesId = Uuid.random(),
        clubId = clubId,
        chosenById = chosenById,
        imdbId = "tt0903747",
        originalTitle = "Breaking Bad",
        translations = emptyList(),
        displayTitlePreference = ORIGINAL,
        createdAt = Clock.System.now(),
    )

    private fun watchlistEntry(memberId: Uuid) = WatchlistEntryRow(
        id = Uuid.random(),
        clubId = clubId,
        memberId = memberId,
        mediaItemId = Uuid.random(),
        type = MOVIE,
        title = "A Movie",
        imdbId = "tt0000000",
        position = 0,
        createdAt = Clock.System.now(),
    )
}
