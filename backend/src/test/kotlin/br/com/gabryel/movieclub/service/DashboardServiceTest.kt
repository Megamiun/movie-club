package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.ClubRole.MEMBER
import br.com.gabryel.movieclub.db.DisplayTitlePreference.ORIGINAL
import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.RatingScaleType.SENTIMENT
import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.dto.ClubMembershipRow
import br.com.gabryel.movieclub.db.repositories.dto.MeetingRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.RatingOptionRow
import br.com.gabryel.movieclub.exception.ForbiddenException
import io.mockk.every
import io.mockk.mockk
import kotlinx.datetime.LocalDate
import java.math.BigDecimal
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.time.Clock
import kotlin.uuid.Uuid

class DashboardServiceTest {
    private val meetingRepository = mockk<MeetingRepository>()
    private val meetingService = mockk<MeetingService>()
    private val clubService = mockk<ClubService>()
    private val dashboardService = DashboardService(meetingRepository, meetingService, clubService)

    private val clubId = Uuid.random()
    private val memberId = Uuid.random()
    private val otherMemberId = Uuid.random()

    private val bestOption = RatingOptionRow(Uuid.random(), Uuid.random(), "Excepcional!", 0, "#11734B")
    private val worstOption = RatingOptionRow(Uuid.random(), Uuid.random(), "Horrível", 1, "#B10202")
    private val sentimentOption = RatingOptionRow(Uuid.random(), Uuid.random(), "Adorei", 0, "#C6DBE1")
    private val qualityScale = RatingScaleWithOptions(Uuid.random(), QUALITY, listOf(bestOption, worstOption))
    private val sentimentScale = RatingScaleWithOptions(Uuid.random(), SENTIMENT, listOf(sentimentOption))

    @Test
    fun `getDashboard propagates the read gate's rejection`() {
        every { clubService.readScope(clubId, memberId) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { dashboardService.getDashboard(clubId, memberId) }
    }

    @Test
    fun `getDashboard drops ratings of members who opted out from an anonymous viewer`() {
        val movie = movieRow()
        val optedOutReview = MovieReviewRow(movie.globalMovieId, otherMemberId, qualityOptionId = bestOption.id)
        val optedInReview = MovieReviewRow(movie.globalMovieId, memberId, qualityOptionId = worstOption.id)
        val scope = ReadScope(
            null,
            lazyOf(
                listOf(
                    ClubMembershipRow(clubId, memberId, MEMBER, 0, Clock.System.now(), reviewsPublic = true),
                    ClubMembershipRow(clubId, otherMemberId, MEMBER, 1, Clock.System.now(), reviewsPublic = false),
                ),
            ),
        )
        stub(
            picks = listOf(MeetingMoviePick(movie, listOf(optedOutReview, optedInReview))),
            viewerMemberId = null,
            scope = scope,
        )

        val result = dashboardService.getDashboard(clubId, null)

        assertEquals(0, result.qualityDistribution.first { it.label == bestOption.label }.count)
        assertEquals(1, result.qualityDistribution.first { it.label == worstOption.label }.count)
        assertEquals(emptyList(), result.unanimousTopPicks)
    }

    @Test
    fun `getDashboard returns empty stats for a period with no movies`() {
        stub(picks = emptyList())

        val result = dashboardService.getDashboard(clubId, memberId)

        assertEquals(0, result.movieCount)
        assertEquals(emptyList(), result.genreCounts)
        assertEquals(emptyList(), result.unanimousTopPicks)
        assertEquals(null, result.averageRuntimeMinutes)
        assertEquals(null, result.averageImdbRating)
    }

    @Test
    fun `getDashboard counts a multi-genre movie once per genre, not once overall`() {
        val movie = movieRow(genre = listOf("Drama", "Comedy"))
        stub(picks = listOf(MeetingMoviePick(movie, emptyList())))

        val result = dashboardService.getDashboard(clubId, memberId, includeUnrated = true)

        assertEquals(setOf("Drama" to 1, "Comedy" to 1), result.genreCounts.map { it.label to it.count }.toSet())
    }

    @Test
    fun `getDashboard lists every movie tied at the longest runtime, not just one`() {
        val a = movieRow(runtimeMinutes = 120, originalTitle = "A")
        val b = movieRow(runtimeMinutes = 120, originalTitle = "B")
        val c = movieRow(runtimeMinutes = 90, originalTitle = "C")
        stub(picks = listOf(a, b, c).map { MeetingMoviePick(it, emptyList()) })

        val result = dashboardService.getDashboard(clubId, memberId, includeUnrated = true)

        assertEquals(setOf("A", "B"), result.longestMovies.map { it.originalTitle }.toSet())
        assertEquals(listOf("C"), result.shortestMovies.map { it.originalTitle })
    }

    @Test
    fun `getDashboard buckets reviews per member, dropping unrated reviews entirely`() {
        val movie = movieRow()
        val rated = MovieReviewRow(movie.globalMovieId, memberId, qualityOptionId = bestOption.id)
        val unrated = MovieReviewRow(movie.globalMovieId, otherMemberId, qualityOptionId = null)
        stub(picks = listOf(MeetingMoviePick(movie, listOf(rated, unrated))))

        val result = dashboardService.getDashboard(clubId, memberId)

        assertEquals(1, result.qualityDistribution.first { it.label == bestOption.label }.count)
        assertEquals(listOf(bestOption.label, worstOption.label), result.qualityDistribution.map { it.label })
    }

    @Test
    fun `getDashboard never counts a solo rating as a unanimous pick`() {
        val movie = movieRow()
        val review = MovieReviewRow(movie.globalMovieId, memberId, qualityOptionId = bestOption.id)
        stub(picks = listOf(MeetingMoviePick(movie, listOf(review))))

        val result = dashboardService.getDashboard(clubId, memberId)

        assertEquals(emptyList(), result.unanimousTopPicks)
    }

    @Test
    fun `getDashboard surfaces a movie every rater gave the best option as a unanimous pick`() {
        val movie = movieRow()
        val reviewA = MovieReviewRow(movie.globalMovieId, memberId, qualityOptionId = bestOption.id)
        val reviewB = MovieReviewRow(movie.globalMovieId, otherMemberId, qualityOptionId = bestOption.id)
        stub(picks = listOf(MeetingMoviePick(movie, listOf(reviewA, reviewB))))

        val result = dashboardService.getDashboard(clubId, memberId)

        assertEquals(1, result.unanimousTopPicks.size)
        assertEquals(2, result.unanimousTopPicks.single().raterCount)
    }

    @Test
    fun `getDashboard excludes movies with no IMDb rating from the average`() {
        val rated = movieRow(imdbRating = BigDecimal("8.0"))
        val unrated = movieRow(imdbRating = null)
        stub(picks = listOf(rated, unrated).map { MeetingMoviePick(it, emptyList()) })

        val result = dashboardService.getDashboard(clubId, memberId, includeUnrated = true)

        assertEquals(8.0, result.averageImdbRating)
        assertEquals(1, result.imdbBuckets.first { it.label == "No IMDb rating" }.count)
    }

    @Test
    fun `getDashboard leaves out movies nobody has rated by default`() {
        val watched = movieRow(originalTitle = "Watched", runtimeMinutes = 100)
        val planned = movieRow(originalTitle = "Planned", runtimeMinutes = 200)
        stub(
            picks = listOf(
                MeetingMoviePick(watched, listOf(MovieReviewRow(watched.globalMovieId, memberId, qualityOptionId = bestOption.id))),
                MeetingMoviePick(planned, emptyList()),
            ),
        )

        val result = dashboardService.getDashboard(clubId, memberId)

        assertEquals(1, result.movieCount)
        assertEquals(listOf("Watched"), result.longestMovies.map { it.originalTitle })
    }

    @Test
    fun `getDashboard includes unrated movies when asked to`() {
        val watched = movieRow(originalTitle = "Watched")
        val planned = movieRow(originalTitle = "Planned")
        stub(
            picks = listOf(
                MeetingMoviePick(watched, listOf(MovieReviewRow(watched.globalMovieId, memberId, qualityOptionId = bestOption.id))),
                MeetingMoviePick(planned, emptyList()),
            ),
        )

        val result = dashboardService.getDashboard(clubId, memberId, includeUnrated = true)

        assertEquals(2, result.movieCount)
    }

    private fun stub(
        picks: List<MeetingMoviePick>,
        roster: List<ClubMemberDetail> = defaultRoster(),
        viewerMemberId: Uuid? = memberId,
        scope: ReadScope = ReadScope(memberId, lazyOf(emptyList())),
    ) {
        val meetingRow = MeetingRow(Uuid.random(), clubId, LocalDate(2026, 1, 1), null)
        every { clubService.readScope(clubId, viewerMemberId) } returns scope
        every { meetingRepository.listByClubInRange(clubId, null, null) } returns listOf(meetingRow)
        every { meetingService.loadPicks(listOf(meetingRow)) } returns
            listOf(MeetingWithPicks(meetingRow.id, clubId, meetingRow.date, null, picks, emptyList()))
        every { clubService.getRatingScales(clubId, viewerMemberId) } returns listOf(qualityScale, sentimentScale)
        every { clubService.getClub(clubId, viewerMemberId) } returns
            ClubDetail(clubId, "Club", emptyList(), emptyList(), Clock.System.now(), roster)
    }

    private fun defaultRoster() = listOf(
        ClubMemberDetail(memberId, "Me", MEMBER, 0),
        ClubMemberDetail(otherMemberId, "Other", MEMBER, 1),
    )

    private fun movieRow(
        id: Uuid = Uuid.random(),
        globalMovieId: Uuid = Uuid.random(),
        chosenById: Uuid = memberId,
        originalTitle: String = "A Movie",
        genre: List<String>? = null,
        originCountry: List<String>? = null,
        year: Int? = null,
        runtimeMinutes: Int? = null,
        imdbRating: BigDecimal? = null,
    ) = MovieRow(
        id = id,
        globalMovieId = globalMovieId,
        meetingId = Uuid.random(),
        chosenById = chosenById,
        imdbId = "tt0000000",
        originalTitle = originalTitle,
        translations = emptyList(),
        displayTitlePreference = ORIGINAL,
        genre = genre,
        originCountry = originCountry,
        year = year,
        runtimeMinutes = runtimeMinutes,
        imdbRating = imdbRating,
        createdAt = Clock.System.now(),
    )
}
