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

    @Test
    fun `getDashboard for one member counts only movies they rated, using only their own ratings`() {
        val ratedByMe = movieRow()
        val ratedByOtherOnly = movieRow()
        stub(
            picks = listOf(
                MeetingMoviePick(
                    ratedByMe,
                    listOf(
                        MovieReviewRow(ratedByMe.globalMovieId, memberId, qualityOptionId = bestOption.id),
                        MovieReviewRow(ratedByMe.globalMovieId, otherMemberId, qualityOptionId = worstOption.id),
                    ),
                ),
                MeetingMoviePick(
                    ratedByOtherOnly,
                    listOf(MovieReviewRow(ratedByOtherOnly.globalMovieId, otherMemberId, qualityOptionId = bestOption.id)),
                ),
            ),
        )

        val result = dashboardService.getDashboard(clubId, memberId, memberId = memberId)

        assertEquals(1, result.movieCount)
        assertEquals(1, result.qualityDistribution.first { it.label == bestOption.label }.count)
        assertEquals(0, result.qualityDistribution.first { it.label == worstOption.label }.count)
    }

    @Test
    fun `getDashboard for one member drops the unanimous picks, which only make sense across members`() {
        val movie = movieRow()
        val reviews = listOf(
            MovieReviewRow(movie.globalMovieId, memberId, qualityOptionId = bestOption.id),
            MovieReviewRow(movie.globalMovieId, otherMemberId, qualityOptionId = bestOption.id),
        )
        stub(picks = listOf(MeetingMoviePick(movie, reviews)))

        assertEquals(1, dashboardService.getDashboard(clubId, memberId).unanimousTopPicks.size)
        assertEquals(emptyList(), dashboardService.getDashboard(clubId, memberId, memberId = memberId).unanimousTopPicks)
    }

    @Test
    fun `getDashboard for one member returns only that member's profile`() {
        val movie = movieRow()
        stub(
            picks = listOf(MeetingMoviePick(movie, listOf(MovieReviewRow(movie.globalMovieId, memberId, qualityOptionId = bestOption.id)))),
        )

        val profiles = dashboardService.getDashboard(clubId, memberId, memberId = otherMemberId).memberProfiles

        assertEquals(listOf(otherMemberId), profiles.map { it.memberId })
    }

    @Test
    fun `getDashboard splits each bucket's count by the member who chose the movie`() {
        val byMe = movieRow(genre = listOf("Drama"), year = 2001, chosenById = memberId)
        val byOther = movieRow(genre = listOf("Drama"), year = 2001, chosenById = otherMemberId)
        val review = { movie: MovieRow -> listOf(MovieReviewRow(movie.globalMovieId, memberId, qualityOptionId = bestOption.id)) }
        stub(picks = listOf(MeetingMoviePick(byMe, review(byMe)), MeetingMoviePick(byOther, review(byOther))))

        val result = dashboardService.getDashboard(clubId, memberId)

        val drama = result.genreCounts.single { it.label == "Drama" }
        assertEquals(2, drama.count)
        assertEquals(setOf(memberId to 1, otherMemberId to 1), drama.chooserCounts.map { it.memberId to it.count }.toSet())
        assertEquals(2, result.releaseYearBuckets.single().chooserCounts.size)
    }

    @Test
    fun `getDashboard for one member finds the longest movie among the picks they chose, even unrated ones`() {
        val chosenUnrated = movieRow(chosenById = memberId, runtimeMinutes = 200)
        val ratedByMe = movieRow(chosenById = otherMemberId, runtimeMinutes = 300)
        stub(
            picks = listOf(
                MeetingMoviePick(chosenUnrated, emptyList()),
                MeetingMoviePick(ratedByMe, listOf(MovieReviewRow(ratedByMe.globalMovieId, memberId, qualityOptionId = bestOption.id))),
            ),
        )

        val result = dashboardService.getDashboard(clubId, memberId, includeUnrated = true, memberId = memberId)

        assertEquals(listOf(chosenUnrated.id), result.longestMovies.map { it.movieId })
    }

    @Test
    fun `getDashboard for one member leaves out their unrated picks from longest and shortest unless unrated is included`() {
        val chosenUnrated = movieRow(chosenById = memberId, runtimeMinutes = 200)
        stub(picks = listOf(MeetingMoviePick(chosenUnrated, emptyList())))

        assertEquals(emptyList(), dashboardService.getDashboard(clubId, memberId, memberId = memberId).longestMovies)
        assertEquals(
            listOf(chosenUnrated.id),
            dashboardService.getDashboard(clubId, memberId, includeUnrated = true, memberId = memberId).longestMovies.map { it.movieId },
        )
    }

    @Test
    fun `getDashboard for one member totals the runtime of the picks they chose`() {
        val chosenA = movieRow(chosenById = memberId, runtimeMinutes = 100)
        val chosenB = movieRow(chosenById = memberId, runtimeMinutes = 50)
        val other = movieRow(chosenById = otherMemberId, runtimeMinutes = 300)
        stub(
            picks = listOf(
                MeetingMoviePick(chosenA, emptyList()),
                MeetingMoviePick(chosenB, emptyList()),
                MeetingMoviePick(other, listOf(MovieReviewRow(other.globalMovieId, memberId, qualityOptionId = bestOption.id))),
            ),
        )

        val result = dashboardService.getDashboard(clubId, memberId, includeUnrated = true, memberId = memberId)

        assertEquals(2, result.chosenMovieCount)
        assertEquals(150, result.chosenRuntimeMinutes)
        assertEquals(null, dashboardService.getDashboard(clubId, memberId).chosenRuntimeMinutes)
    }

    @Test
    fun `getDashboard for one member averages the runtime of the picks they chose`() {
        val chosen = movieRow(chosenById = memberId, runtimeMinutes = 100)
        val other = movieRow(chosenById = otherMemberId, runtimeMinutes = 300)
        stub(picks = listOf(chosen, other).map { ratedByMe(it) })

        assertEquals(100.0, dashboardService.getDashboard(clubId, memberId, memberId = memberId).averageRuntimeMinutes)
        assertEquals(200.0, dashboardService.getDashboard(clubId, memberId).averageRuntimeMinutes)
    }

    @Test
    fun `getDashboard splits IMDb bands by the member who chose the movie`() {
        val byMe = movieRow(chosenById = memberId, imdbRating = BigDecimal("8.1"))
        val byOther = movieRow(chosenById = otherMemberId, imdbRating = BigDecimal("8.5"))
        stub(picks = listOf(byMe, byOther).map { ratedByMe(it) })

        val band = dashboardService.getDashboard(clubId, memberId).imdbBuckets.first { it.label == "8.0+" }

        assertEquals(2, band.count)
        assertEquals(setOf(memberId to 1, otherMemberId to 1), band.chooserCounts.map { it.memberId to it.count }.toSet())
    }

    @Test
    fun `getDashboard needs more than one liked movie to call a genre a favorite`() {
        val dramas = List(3) { movieRow(genre = listOf("Drama")) }
        val western = movieRow(genre = listOf("Western"))
        stub(picks = (dramas + western).map { ratedByMe(it) })

        assertEquals(listOf("Drama"), myFavoriteGenres())
    }

    @Test
    fun `getDashboard falls back to the best liked genre when none has enough ratings`() {
        stub(picks = listOf(ratedByMe(movieRow(genre = listOf("Western")))))

        assertEquals(listOf("Western"), myFavoriteGenres())
    }

    @Test
    fun `getDashboard for one member counts their unrated picks in the total too when unrated is included`() {
        val planned = movieRow(chosenById = memberId, runtimeMinutes = 100)
        val plannedByOther = movieRow(chosenById = otherMemberId, runtimeMinutes = 300)
        stub(
            picks = listOf(
                ratedByMe(movieRow(chosenById = otherMemberId, runtimeMinutes = 50)),
                MeetingMoviePick(planned, emptyList()),
                MeetingMoviePick(plannedByOther, emptyList()),
            ),
        )

        val result = dashboardService.getDashboard(clubId, memberId, includeUnrated = true, memberId = memberId)

        assertEquals(2 to 1, result.movieCount to result.chosenMovieCount)
        assertEquals(150 to 100, result.totalRuntimeMinutes to result.chosenRuntimeMinutes)
    }

    @Test
    fun `getDashboard ignores a runtime of zero, which means unknown`() {
        val known = movieRow(runtimeMinutes = 100)
        stub(picks = listOf(known, movieRow(runtimeMinutes = 0)).map { ratedByMe(it) })

        val result = dashboardService.getDashboard(clubId, memberId)

        assertEquals(listOf(known.id), result.shortestMovies.map { it.movieId })
        assertEquals(100.0, result.averageRuntimeMinutes)
    }

    private fun ratedByMe(movie: MovieRow) =
        MeetingMoviePick(movie, listOf(MovieReviewRow(movie.globalMovieId, memberId, qualityOptionId = bestOption.id)))

    private fun myFavoriteGenres() =
        dashboardService.getDashboard(clubId, memberId).memberProfiles.first { it.memberId == memberId }.bestLikedGenres
}
