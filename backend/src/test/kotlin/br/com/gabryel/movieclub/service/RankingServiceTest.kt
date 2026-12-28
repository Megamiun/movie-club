package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.ClubRole.MEMBER
import br.com.gabryel.movieclub.db.DisplayTitlePreference.ORIGINAL
import br.com.gabryel.movieclub.db.RatingScaleType
import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.MovieRepository
import br.com.gabryel.movieclub.db.repositories.PersonalRankRepository
import br.com.gabryel.movieclub.db.repositories.RatingScaleRepository
import br.com.gabryel.movieclub.db.repositories.dto.ClubMembershipRow
import br.com.gabryel.movieclub.db.repositories.dto.MeetingRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.PersonalMovieRankRow
import br.com.gabryel.movieclub.db.repositories.dto.RatingOptionRow
import br.com.gabryel.movieclub.db.repositories.dto.RatingScaleRow
import br.com.gabryel.movieclub.exception.NotFoundException
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.uuid.Uuid

class RankingServiceTest {
    private val personalRankRepository = mockk<PersonalRankRepository>(relaxed = true)
    private val movieRepository = mockk<MovieRepository>()
    private val meetingRepository = mockk<MeetingRepository>()
    private val ratingScaleRepository = mockk<RatingScaleRepository>()
    private val clubService = mockk<ClubService>()
    private val rankingService =
        RankingService(personalRankRepository, movieRepository, meetingRepository, ratingScaleRepository, clubService)

    private val clubId = Uuid.random()
    private val memberId = Uuid.random()
    private val meeting = MeetingRow(Uuid.random(), clubId, LocalDate(2026, 1, 1), null)
    private val option = Uuid.random()
    private val qualityScale = RatingScaleRow(Uuid.random(), clubId, RatingScaleType.QUALITY)
    private val sentimentScale = RatingScaleRow(Uuid.random(), clubId, RatingScaleType.SENTIMENT)
    private val qualityBest = Uuid.random()
    private val qualityWorst = Uuid.random()
    private val sentimentBest = Uuid.random()
    private val sentimentWorst = Uuid.random()

    private val alpha = movieRow("Alpha")
    private val bravo = movieRow("Bravo")
    private val charlie = movieRow("Charlie")

    @Test
    fun `listMovies lists manually ranked movies first and unranked rated movies last without a position`() {
        stub(
            movies = listOf(alpha, bravo, charlie),
            reviews = listOf(rated(alpha), rated(bravo), MovieReviewRow(charlie.globalMovieId, memberId)),
            stored = listOf(
                PersonalMovieRankRow(charlie.globalMovieId, 0),
                PersonalMovieRankRow(bravo.globalMovieId, 0),
            ),
        )
        every { clubService.readScope(clubId, null) } returns ReadScope(null, lazyOf(listOf(membership(memberId))))

        val ranked = rankingService.listMovies(clubId, memberId)

        assertEquals(listOf(bravo.globalMovieId, alpha.globalMovieId), ranked.map { it.movie.globalMovieId })
        assertEquals(listOf(0, null), ranked.map { it.position })
    }

    @Test
    fun `unranked movies are ordered by the product of their normalized ratings`() {
        stub(
            movies = listOf(alpha, bravo, charlie),
            reviews = listOf(
                MovieReviewRow(alpha.globalMovieId, memberId, qualityOptionId = qualityWorst, sentimentOptionId = sentimentWorst),
                MovieReviewRow(bravo.globalMovieId, memberId, qualityOptionId = qualityBest, sentimentOptionId = sentimentBest),
                MovieReviewRow(charlie.globalMovieId, memberId, qualityOptionId = qualityBest),
            ),
            stored = emptyList(),
        )
        every { clubService.readScope(clubId, null) } returns ReadScope(null, lazyOf(listOf(membership(memberId))))

        val ranked = rankingService.listMovies(clubId, memberId)

        assertEquals(
            listOf(bravo.globalMovieId, charlie.globalMovieId, alpha.globalMovieId),
            ranked.map { it.movie.globalMovieId },
        )
    }

    @Test
    fun `rankPicks orders picks that are already loaded without fetching them again`() {
        every { personalRankRepository.listMovieRanks(clubId, memberId) } returns
            listOf(PersonalMovieRankRow(alpha.globalMovieId, 0), PersonalMovieRankRow(charlie.globalMovieId, 1))
        val picks = listOf(bravo, charlie, charlie).map { MeetingMoviePick(it, listOf(rated(it))) }

        val ranked = rankingService.rankPicks(clubId, memberId, picks, emptyList())

        assertEquals(listOf(charlie.globalMovieId to 0, bravo.globalMovieId to null), ranked.map { it.movie.globalMovieId to it.position })
        verify(exactly = 0) { movieRepository.listByMeetings(any()) }
    }

    @Test
    fun `listMovies hides a ranking from an anonymous viewer when reviews are not public`() {
        stub(movies = listOf(alpha), reviews = listOf(rated(alpha)), stored = emptyList())
        every { clubService.readScope(clubId, null) } returns
            ReadScope(null, lazyOf(listOf(membership(memberId, reviewsPublic = false))))

        assertTrue(rankingService.listMovies(clubId, memberId).isEmpty())
    }

    @Test
    fun `moveMovie places the movie at the target index and saves every rated position`() {
        stub(
            movies = listOf(alpha, bravo, charlie),
            reviews = listOf(rated(alpha), rated(bravo), rated(charlie)),
            stored = listOf(
                PersonalMovieRankRow(alpha.globalMovieId, 0),
                PersonalMovieRankRow(bravo.globalMovieId, 1),
                PersonalMovieRankRow(charlie.globalMovieId, 2),
            ),
        )

        rankingService.moveMovie(clubId, memberId, charlie.globalMovieId, 0)

        verify {
            personalRankRepository.saveMovieRanks(
                clubId,
                memberId,
                mapOf(charlie.globalMovieId to 0, alpha.globalMovieId to 1, bravo.globalMovieId to 2),
            )
        }
    }

    @Test
    fun `moveMovie ranks a rated movie the member had never placed`() {
        stub(
            movies = listOf(alpha, bravo),
            reviews = listOf(rated(alpha), rated(bravo)),
            stored = listOf(PersonalMovieRankRow(alpha.globalMovieId, 0)),
        )

        rankingService.moveMovie(clubId, memberId, bravo.globalMovieId, 0)

        verify {
            personalRankRepository.saveMovieRanks(
                clubId,
                memberId,
                mapOf(bravo.globalMovieId to 0, alpha.globalMovieId to 1),
            )
        }
    }

    @Test
    fun `moveMovie clamps the target index to the end of the list`() {
        stub(
            movies = listOf(alpha, bravo),
            reviews = listOf(rated(alpha), rated(bravo)),
            stored = listOf(PersonalMovieRankRow(alpha.globalMovieId, 0), PersonalMovieRankRow(bravo.globalMovieId, 1)),
        )

        rankingService.moveMovie(clubId, memberId, alpha.globalMovieId, 99)

        verify {
            personalRankRepository.saveMovieRanks(
                clubId,
                memberId,
                mapOf(bravo.globalMovieId to 0, alpha.globalMovieId to 1),
            )
        }
    }

    @Test
    fun `moveMovie rejects a movie the member has not rated`() {
        stub(movies = listOf(alpha), reviews = emptyList(), stored = emptyList())

        assertFailsWith<NotFoundException> { rankingService.moveMovie(clubId, memberId, alpha.globalMovieId, 0) }
    }

    private fun stub(
        movies: List<MovieRow>,
        reviews: List<MovieReviewRow>,
        stored: List<PersonalMovieRankRow>,
    ) {
        every { clubService.requireMembership(clubId, memberId) } returns membership(memberId)
        every { meetingRepository.listByClub(clubId) } returns listOf(meeting)
        every { movieRepository.listByMeetings(listOf(meeting.id)) } returns movies
        every { movieRepository.listReviewsByMovies(movies.map { it.globalMovieId }) } returns reviews
        every { personalRankRepository.listMovieRanks(clubId, memberId) } returns stored
        every { ratingScaleRepository.findScales(clubId) } returns listOf(qualityScale, sentimentScale)
        every { ratingScaleRepository.findOptions(qualityScale.id) } returns listOf(
            RatingOptionRow(qualityBest, qualityScale.id, "Best", 0, "#000000"),
            RatingOptionRow(qualityWorst, qualityScale.id, "Worst", 1, "#000000"),
        )
        every { ratingScaleRepository.findOptions(sentimentScale.id) } returns listOf(
            RatingOptionRow(sentimentBest, sentimentScale.id, "Best", 0, "#000000"),
            RatingOptionRow(sentimentWorst, sentimentScale.id, "Worst", 1, "#000000"),
        )
    }

    private fun rated(movie: MovieRow) = MovieReviewRow(movie.globalMovieId, memberId, qualityOptionId = option)

    private fun membership(id: Uuid, reviewsPublic: Boolean = true) =
        ClubMembershipRow(clubId, id, MEMBER, 0, Clock.System.now(), reviewsPublic = reviewsPublic)

    private fun movieRow(title: String) = MovieRow(
        id = Uuid.random(),
        globalMovieId = Uuid.random(),
        meetingId = meeting.id,
        chosenById = memberId,
        imdbId = "tt0000000",
        originalTitle = title,
        translations = emptyList(),
        displayTitlePreference = ORIGINAL,
        createdAt = Clock.System.now(),
    )
}
