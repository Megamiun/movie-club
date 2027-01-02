package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.ClubRole.MEMBER
import br.com.gabryel.movieclub.db.DisplayTitlePreference.CUSTOM
import br.com.gabryel.movieclub.db.DisplayTitlePreference.LANGUAGE
import br.com.gabryel.movieclub.db.DisplayTitlePreference.ORIGINAL
import br.com.gabryel.movieclub.db.EntityType.MEETING_MOVIE
import br.com.gabryel.movieclub.db.MediaItemType.MOVIE
import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.RatingScaleType.SENTIMENT
import br.com.gabryel.movieclub.db.repositories.MediaItemRepository
import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.MovieRepository
import br.com.gabryel.movieclub.db.repositories.PersonRepository
import br.com.gabryel.movieclub.db.repositories.dto.ClubMembershipRow
import br.com.gabryel.movieclub.db.repositories.dto.MediaItemRow
import br.com.gabryel.movieclub.db.repositories.dto.MeetingRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.PersonRow
import br.com.gabryel.movieclub.db.repositories.dto.Translation
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.exception.ForbiddenException
import br.com.gabryel.movieclub.exception.NotFoundException
import br.com.gabryel.movieclub.service.omdb.OmdbClient
import br.com.gabryel.movieclub.service.tmdb.TmdbClient
import br.com.gabryel.movieclub.service.tmdb.TmdbCredits
import br.com.gabryel.movieclub.service.tmdb.TmdbCrewMember
import br.com.gabryel.movieclub.service.tmdb.TmdbExternalIds
import br.com.gabryel.movieclub.service.tmdb.TmdbMovieDetails
import br.com.gabryel.movieclub.service.tmdb.TmdbMovieSearchItem
import br.com.gabryel.movieclub.service.tmdb.TmdbMovieSummary
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.runBlocking
import kotlinx.datetime.LocalDate
import java.math.BigDecimal
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.time.Clock
import kotlin.uuid.Uuid

class MovieServiceTest {
    private val movieRepository = mockk<MovieRepository>()
    private val meetingRepository = mockk<MeetingRepository>()
    private val clubService = mockk<ClubService>()
    private val tmdbClient = mockk<TmdbClient>()
    private val omdbClient = mockk<OmdbClient>()
    private val mediaItemRepository = mockk<MediaItemRepository>()
    private val personRepository = mockk<PersonRepository>()
    private val auditLogService = mockk<AuditLogService>(relaxed = true)
    private val movieService = MovieService(
        movieRepository,
        meetingRepository,
        clubService,
        mediaItemRepository,
        tmdbClient,
        omdbClient,
        personRepository,
        auditLogService,
    )

    private val clubId = Uuid.random()
    private val memberId = Uuid.random()
    private val meetingId = Uuid.random()

    init {
        every {
            mediaItemRepository.findOrCreate(any(), any(), any(), any(), any(), any(), any())
        } returns mediaItem()
        every { movieRepository.findByMeetingAndImdbId(any(), any()) } returns null
        coEvery { omdbClient.getImdbRating(any()) } returns null
    }

    @Test
    fun `addMovie throws BadRequestException for an unparseable imdb id`(): Unit = runBlocking {
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()

        assertFailsWith<BadRequestException> { movieService.addMovie(meetingId, memberId, "not-an-imdb-id") }
    }

    @Test
    fun `addMovie throws BadRequestException when TMDB has no match`(): Unit = runBlocking {
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        coEvery { tmdbClient.findByImdbId("tt4857264") } returns null

        assertFailsWith<BadRequestException> { movieService.addMovie(meetingId, memberId, "tt4857264") }
    }

    @Test
    fun `addMovie creates a movie populated entirely from TMDB`() = runBlocking {
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        coEvery { tmdbClient.findByImdbId("tt4857264") } returns TmdbMovieSummary(id = 411088)

        coEvery { tmdbClient.getMovieDetails(411088) } returns TmdbMovieDetails(
            originalTitle = "Contratiempo",
            title = "The Invisible Guest",
            releaseDate = "2017-01-06",
            runtime = 107,
            externalIds = TmdbExternalIds(imdbId = "tt4857264"),
        )

        val created = movie()
        every {
            movieRepository.create(
                meetingId = meetingId,
                chosenById = memberId,
                imdbId = "tt4857264",
                metadata = match {
                    it.tmdbId == "411088" &&
                        it.originalTitle == "Contratiempo" &&
                        it.translations == emptyList<Translation>() &&
                        it.year == 2017 &&
                        it.directorPersonId == null &&
                        it.runtimeMinutes == 107 &&
                        it.genre == emptyList<String>() &&
                        it.originCountry == emptyList<String>()
                },
                mediaItemId = any(),
            )
        } returns created

        assertEquals(created, movieService.addMovie(meetingId, memberId, "https://www.imdb.com/title/tt4857264/"))
    }

    @Test
    fun `addMovieByTmdbId records the chosen member and logs the creation against them`(): Unit = runBlocking {
        val chosenById = Uuid.random()
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.requireMembership(clubId, chosenById) } returns membership()
        coEvery { tmdbClient.getMovieDetails(411088) } returns TmdbMovieDetails(
            originalTitle = "Contratiempo",
            title = "The Invisible Guest",
            externalIds = TmdbExternalIds(imdbId = "tt4857264"),
        )
        val pickId = Uuid.random()
        every {
            movieRepository.create(
                meetingId = meetingId,
                chosenById = chosenById,
                imdbId = "tt4857264",
                metadata = any(),
                mediaItemId = any(),
            )
        } returns movie(id = pickId)

        movieService.addMovieByTmdbId(meetingId, memberId, 411088, chosenById = chosenById)

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = MEETING_MOVIE,
                entityId = pickId,
                field = "created",
                changedBy = memberId,
                subjectMemberId = chosenById,
                newValue = mapOf("meetingId" to meetingId.toString(), "imdbId" to "tt4857264"),
            )
        }
    }

    @Test
    fun `addMovie logs the pick's creation`() = runBlocking {
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        coEvery { tmdbClient.findByImdbId("tt4857264") } returns TmdbMovieSummary(id = 411088)
        coEvery { tmdbClient.getMovieDetails(411088) } returns TmdbMovieDetails(
            originalTitle = "Contratiempo",
            title = "The Invisible Guest",
            externalIds = TmdbExternalIds(imdbId = "tt4857264"),
        )
        val pickId = Uuid.random()
        val created = movie(id = pickId)
        every {
            movieRepository.create(
                meetingId = meetingId,
                chosenById = memberId,
                imdbId = "tt4857264",
                metadata = any(),
                mediaItemId = any(),
            )
        } returns created

        movieService.addMovie(meetingId, memberId, "tt4857264")

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = MEETING_MOVIE,
                entityId = pickId,
                field = "created",
                changedBy = memberId,
                subjectMemberId = memberId,
                newValue = mapOf("meetingId" to meetingId.toString(), "imdbId" to "tt4857264"),
            )
        }
    }

    @Test
    fun `addMovie throws BadRequestException when the movie is already in this meeting`(): Unit = runBlocking {
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        coEvery { tmdbClient.findByImdbId("tt4857264") } returns TmdbMovieSummary(id = 411088)
        coEvery { tmdbClient.getMovieDetails(411088) } returns TmdbMovieDetails(
            originalTitle = "Contratiempo",
            title = "The Invisible Guest",
            externalIds = TmdbExternalIds(imdbId = "tt4857264"),
        )
        every { movieRepository.findByMeetingAndImdbId(meetingId, "tt4857264") } returns movie()

        assertFailsWith<BadRequestException> { movieService.addMovie(meetingId, memberId, "tt4857264") }
    }

    @Test
    fun `addMovie merges in the IMDB rating fetched from OMDb`() = runBlocking {
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        coEvery { tmdbClient.findByImdbId("tt4857264") } returns TmdbMovieSummary(id = 411088)
        coEvery { tmdbClient.getMovieDetails(411088) } returns TmdbMovieDetails(
            originalTitle = "Contratiempo",
            title = "The Invisible Guest",
            externalIds = TmdbExternalIds(imdbId = "tt4857264"),
        )
        coEvery { omdbClient.getImdbRating("tt4857264") } returns BigDecimal("8.2")

        val created = movie()
        every {
            movieRepository.create(
                meetingId = meetingId,
                chosenById = memberId,
                imdbId = "tt4857264",
                metadata = match { it.imdbRating == BigDecimal("8.2") },
                mediaItemId = any(),
            )
        } returns created

        assertEquals(created, movieService.addMovie(meetingId, memberId, "tt4857264"))
    }

    @Test
    fun `addMovie resolves the director's IMDB id via a TMDB person lookup and finds-or-creates their Person row`() = runBlocking {
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        coEvery { tmdbClient.findByImdbId("tt4857264") } returns TmdbMovieSummary(id = 411088)
        coEvery { tmdbClient.getMovieDetails(411088) } returns TmdbMovieDetails(
            originalTitle = "Contratiempo",
            title = "The Invisible Guest",
            externalIds = TmdbExternalIds(imdbId = "tt4857264"),
            credits = TmdbCredits(crew = listOf(TmdbCrewMember("Oriol Paulo", "Director", id = 1181819))),
        )
        coEvery { tmdbClient.getPersonExternalIds(1181819) } returns TmdbExternalIds(imdbId = "nm1181819")
        val directorId = Uuid.random()
        every {
            personRepository.findOrCreate("Oriol Paulo", "1181819", "nm1181819")
        } returns PersonRow(directorId, "Oriol Paulo", "nm1181819", "1181819")

        val created = movie()
        every {
            movieRepository.create(
                meetingId = meetingId,
                chosenById = memberId,
                imdbId = "tt4857264",
                metadata = match { it.directorPersonId == directorId },
                mediaItemId = any(),
            )
        } returns created

        assertEquals(created, movieService.addMovie(meetingId, memberId, "tt4857264"))
    }

    @Test
    fun `addMovie tolerates a failed director IMDB lookup, still resolving the Person row by TMDB id alone`() = runBlocking {
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        coEvery { tmdbClient.findByImdbId("tt4857264") } returns TmdbMovieSummary(id = 411088)
        coEvery { tmdbClient.getMovieDetails(411088) } returns TmdbMovieDetails(
            originalTitle = "Contratiempo",
            title = "The Invisible Guest",
            externalIds = TmdbExternalIds(imdbId = "tt4857264"),
            credits = TmdbCredits(crew = listOf(TmdbCrewMember("Oriol Paulo", "Director", id = 1181819))),
        )
        coEvery { tmdbClient.getPersonExternalIds(1181819) } throws RuntimeException("TMDB is down")
        val directorId = Uuid.random()
        every {
            personRepository.findOrCreate("Oriol Paulo", "1181819", null)
        } returns PersonRow(directorId, "Oriol Paulo", null, "1181819")

        val created = movie()
        every {
            movieRepository.create(
                meetingId = meetingId,
                chosenById = memberId,
                imdbId = "tt4857264",
                metadata = match { it.directorPersonId == directorId },
                mediaItemId = any(),
            )
        } returns created

        assertEquals(created, movieService.addMovie(meetingId, memberId, "tt4857264"))
    }

    @Test
    fun `moveToMeeting repoints the pick at the new meeting`() {
        val movieId = Uuid.random()
        val newMeetingId = Uuid.random()
        val moved = movie(id = movieId, meetingId = newMeetingId)
        every { movieRepository.findById(movieId) } returns movie(id = movieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { meetingRepository.findById(newMeetingId) } returns meeting(id = newMeetingId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { movieRepository.findByMeetingAndImdbId(newMeetingId, "tt4857264") } returns null
        every { movieRepository.updateMeeting(movieId, newMeetingId) } returns moved

        assertEquals(moved, movieService.moveToMeeting(movieId, memberId, newMeetingId))
    }

    @Test
    fun `moveToMeeting throws BadRequestException when the meetings belong to different clubs`() {
        val movieId = Uuid.random()
        val otherClubId = Uuid.random()
        val newMeetingId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { meetingRepository.findById(newMeetingId) } returns meeting(id = newMeetingId, clubId = otherClubId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.requireMembership(otherClubId, memberId) } returns membership(clubId = otherClubId)

        assertFailsWith<BadRequestException> { movieService.moveToMeeting(movieId, memberId, newMeetingId) }
    }

    @Test
    fun `moveToMeeting throws BadRequestException when the movie is already in the target meeting`() {
        val movieId = Uuid.random()
        val newMeetingId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { meetingRepository.findById(newMeetingId) } returns meeting(id = newMeetingId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { movieRepository.findByMeetingAndImdbId(newMeetingId, "tt4857264") } returns movie(meetingId = newMeetingId)

        assertFailsWith<BadRequestException> { movieService.moveToMeeting(movieId, memberId, newMeetingId) }
    }

    @Test
    fun `moveToMeeting logs the meetingId change`() {
        val movieId = Uuid.random()
        val newMeetingId = Uuid.random()
        val moved = movie(id = movieId, meetingId = newMeetingId)
        every { movieRepository.findById(movieId) } returns movie(id = movieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { meetingRepository.findById(newMeetingId) } returns meeting(id = newMeetingId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { movieRepository.findByMeetingAndImdbId(newMeetingId, "tt4857264") } returns null
        every { movieRepository.updateMeeting(movieId, newMeetingId) } returns moved

        movieService.moveToMeeting(movieId, memberId, newMeetingId)

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = MEETING_MOVIE,
                entityId = movieId,
                field = "meetingId",
                changedBy = memberId,
                subjectMemberId = memberId,
                oldValue = mapOf("meetingId" to meetingId.toString()),
                newValue = mapOf("meetingId" to newMeetingId.toString()),
            )
        }
    }

    @Test
    fun `deleteMovie logs the pick's deletion`() {
        val movieId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { movieRepository.delete(movieId) } returns Unit

        movieService.deleteMovie(movieId, memberId)

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = MEETING_MOVIE,
                entityId = movieId,
                field = "deleted",
                changedBy = memberId,
                subjectMemberId = memberId,
                oldValue = mapOf("meetingId" to meetingId.toString(), "imdbId" to "tt4857264"),
            )
        }
    }

    @Test
    fun `rate throws BadRequestException when quality option belongs to sentiment scale`() {
        val movieId = Uuid.random()
        val optionId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } throws
            BadRequestException("Rating option is not a QUALITY option")

        assertFailsWith<BadRequestException> { movieService.rate(movieId, memberId, optionId) }
    }

    @Test
    fun `rate accepts independently optional quality and sentiment`() {
        val movieId = Uuid.random()
        val globalMovieId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId, globalMovieId = globalMovieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()

        val review = MovieReviewRow(globalMovieId, memberId, comment = "great")
        every { movieRepository.findReview(globalMovieId, memberId) } returns null
        every { movieRepository.upsertReview(globalMovieId, memberId, comment = "great") } returns review

        assertEquals(review, movieService.rate(movieId, memberId, comment = "great"))
    }

    @Test
    fun `rateQuality throws BadRequestException when option belongs to sentiment scale`() {
        val movieId = Uuid.random()
        val optionId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } throws
            BadRequestException("Rating option is not a QUALITY option")

        assertFailsWith<BadRequestException> { movieService.rateQuality(movieId, memberId, optionId) }
    }

    @Test
    fun `rateQuality only updates the quality rating`() {
        val movieId = Uuid.random()
        val globalMovieId = Uuid.random()
        val optionId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId, globalMovieId = globalMovieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } returns Unit

        val review = MovieReviewRow(globalMovieId, memberId, qualityOptionId = optionId)
        every { movieRepository.findReview(globalMovieId, memberId) } returns null
        every { movieRepository.updateReviewQuality(globalMovieId, memberId, optionId) } returns review

        assertEquals(review, movieService.rateQuality(movieId, memberId, optionId))
    }

    @Test
    fun `rateSentiment only updates the sentiment rating`() {
        val movieId = Uuid.random()
        val globalMovieId = Uuid.random()
        val optionId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId, globalMovieId = globalMovieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.validateRatingOption(clubId, optionId, SENTIMENT) } returns Unit

        val review = MovieReviewRow(globalMovieId, memberId, sentimentOptionId = optionId)
        every { movieRepository.findReview(globalMovieId, memberId) } returns null
        every { movieRepository.updateReviewSentiment(globalMovieId, memberId, optionId) } returns review

        assertEquals(review, movieService.rateSentiment(movieId, memberId, optionId))
    }

    @Test
    fun `rateQuality writes to a different target member's review when one is given`() {
        val movieId = Uuid.random()
        val globalMovieId = Uuid.random()
        val optionId = Uuid.random()
        val targetMemberId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId, globalMovieId = globalMovieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.requireMembership(clubId, targetMemberId) } returns membership(memberId = targetMemberId)
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } returns Unit

        val review = MovieReviewRow(globalMovieId, targetMemberId, qualityOptionId = optionId)
        every { movieRepository.findReview(globalMovieId, targetMemberId) } returns null
        every { movieRepository.updateReviewQuality(globalMovieId, targetMemberId, optionId) } returns review

        assertEquals(review, movieService.rateQuality(movieId, memberId, optionId, targetMemberId))
    }

    @Test
    fun `rateQuality throws ForbiddenException when the target member isn't in the club`() {
        val movieId = Uuid.random()
        val optionId = Uuid.random()
        val targetMemberId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.requireMembership(clubId, targetMemberId) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { movieService.rateQuality(movieId, memberId, optionId, targetMemberId) }
    }

    @Test
    fun `listReviews resolves reviews through the global movie, not the pick`() {
        val movieId = Uuid.random()
        val globalMovieId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId, globalMovieId = globalMovieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.readScope(clubId, memberId) } returns ReadScope(memberId, lazyOf(listOf(membership())))
        val reviews = listOf(MovieReviewRow(globalMovieId, memberId, comment = "great"))
        every { movieRepository.listReviews(globalMovieId) } returns reviews

        assertEquals(reviews, movieService.listReviews(movieId, memberId))
    }

    @Test
    fun `listMovies gives watch links to members only`() {
        val movie = movie().copy(watchLink = "https://example.com/file")
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { movieRepository.listByMeeting(meetingId) } returns listOf(movie)
        every { clubService.readScope(clubId, memberId) } returns ReadScope(memberId, lazyOf(listOf(membership())))
        every { clubService.readScope(clubId, null) } returns ReadScope(null, lazyOf(listOf(membership())))

        assertEquals(movie.watchLink, movieService.listMovies(meetingId, memberId).single().watchLink)
        assertEquals(null, movieService.listMovies(meetingId, null).single().watchLink)
    }

    @Test
    fun `updateWatchLink clears the link when it is blank`() {
        val movie = movie()
        every { movieRepository.findById(movie.id) } returns movie
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { movieRepository.updateWatchLink(movie.id, null) } returns movie

        movieService.updateWatchLink(movie.id, memberId, " ")

        verify { movieRepository.updateWatchLink(movie.id, null) }
    }

    @Test
    fun `updateDisplayTitle throws BadRequestException when CUSTOM has no title`() {
        val movieId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()

        assertFailsWith<BadRequestException> {
            movieService.updateDisplayTitle(movieId, memberId, preference = CUSTOM)
        }
    }

    @Test
    fun `updateDisplayTitle throws BadRequestException when LANGUAGE has no languageCode`() {
        val movieId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.requireMembership(clubId, memberId) } returns membership()

        assertFailsWith<BadRequestException> {
            movieService.updateDisplayTitle(movieId, memberId, preference = LANGUAGE)
        }
    }

    @Test
    fun `listReviews denies a non-member of a private club`() {
        val movieId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.readScope(clubId, memberId) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { movieService.listReviews(movieId, memberId) }
    }

    @Test
    fun `listReviews hides reviews of members who opted out from an anonymous viewer`() {
        val movieId = Uuid.random()
        val globalMovieId = Uuid.random()
        val otherMemberId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId, globalMovieId = globalMovieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        val memberships = listOf(
            membership().copy(reviewsPublic = true),
            membership(memberId = otherMemberId).copy(reviewsPublic = false),
        )
        every { clubService.readScope(clubId, null) } returns ReadScope(null, lazyOf(memberships))
        every { movieRepository.listReviews(globalMovieId) } returns listOf(
            MovieReviewRow(globalMovieId, memberId, comment = "shown"),
            MovieReviewRow(globalMovieId, otherMemberId, comment = "hidden"),
        )

        assertEquals(listOf(MovieReviewRow(globalMovieId, memberId, comment = "shown")), movieService.listReviews(movieId, null))
    }

    @Test
    fun `getMovieForViewer lets an anonymous viewer read a publicly viewable club's movie`() {
        val movieId = Uuid.random()
        val movie = movie(id = movieId)
        every { movieRepository.findById(movieId) } returns movie
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.readScope(clubId, null) } returns ReadScope(null, lazyOf(emptyList()))

        assertEquals(movie, movieService.getMovieForViewer(movieId, null))
    }

    @Test
    fun `getMovieForViewer rejects an anonymous viewer of a private club`() {
        val movieId = Uuid.random()
        every { movieRepository.findById(movieId) } returns movie(id = movieId)
        every { meetingRepository.findById(meetingId) } returns meeting()
        every { clubService.readScope(clubId, null) } throws NotFoundException("Club not found")

        assertFailsWith<NotFoundException> { movieService.getMovieForViewer(movieId, null) }
    }

    private fun meeting(id: Uuid = meetingId, clubId: Uuid = this.clubId) = MeetingRow(id, clubId, LocalDate(2026, 1, 5))

    private fun membership(clubId: Uuid = this.clubId, memberId: Uuid = this.memberId) =
        ClubMembershipRow(clubId, memberId, MEMBER, 0, Clock.System.now())

    private fun movie(id: Uuid = Uuid.random(), meetingId: Uuid = this.meetingId, globalMovieId: Uuid = Uuid.random()) = MovieRow(
        id = id,
        globalMovieId = globalMovieId,
        meetingId = meetingId,
        chosenById = memberId,
        imdbId = "tt4857264",
        tmdbId = "411088",
        originalTitle = "Contratiempo",
        translations = listOf(Translation("en", "US", "English", "The Invisible Guest")),
        displayTitlePreference = ORIGINAL,
        year = 2017,
        director = "Oriol Paulo",
        runtimeMinutes = 107,
        genre = listOf("Drama", "Mystery", "Thriller"),
        originCountry = listOf("ES"),
        productionCountries = listOf("Spain"),
        createdAt = Clock.System.now(),
    )

    private fun mediaItem() = MediaItemRow(
        id = Uuid.random(),
        type = MOVIE,
        imdbId = "tt4857264",
        title = "Contratiempo",
        createdAt = Clock.System.now(),
    )

    @Test
    fun `searchMovies attaches each result's director, and leaves it null when TMDB details fail`(): Unit = runBlocking {
        coEvery { tmdbClient.searchMovies("parasite") } returns listOf(searchItem(496243, "Parasite"), searchItem(1, "Other"))
        coEvery { tmdbClient.getMovieDetails(496243) } returns TmdbMovieDetails(
            originalTitle = "Parasite",
            title = "Parasite",
            credits = TmdbCredits(crew = listOf(TmdbCrewMember(name = "Bong Joon-ho", job = "Director"))),
        )
        coEvery { tmdbClient.getMovieDetails(1) } throws RuntimeException("TMDB down")

        val results = movieService.searchMovies("parasite")

        assertEquals(listOf("Bong Joon-ho", null), results.map { it.director })
    }

    private fun searchItem(id: Int, title: String) = TmdbMovieSearchItem(id = id, title = title, originalTitle = title)

    @Test
    fun `searchMovies resolves an imdb link to its exact movie and skips the title search`(): Unit = runBlocking {
        coEvery { tmdbClient.findByImdbId("tt6751668") } returns TmdbMovieSummary(id = 496243)
        coEvery { tmdbClient.findMovieById(496243) } returns searchItem(496243, "Parasite")

        val results = movieService.searchMovies("https://www.imdb.com/title/tt6751668/")

        assertEquals(listOf(496243), results.map { it.id })
        coVerify(exactly = 0) { tmdbClient.searchMovies(any()) }
    }

    @Test
    fun `searchMovies returns nothing for an imdb id TMDB does not know, without a title search`(): Unit = runBlocking {
        coEvery { tmdbClient.findByImdbId("tt0000001") } returns null

        assertEquals(emptyList(), movieService.searchMovies("tt0000001"))
        coVerify(exactly = 0) { tmdbClient.searchMovies(any()) }
    }

    @Test
    fun `searchMovies puts an exact tmdb id match first and does not repeat it among the title results`(): Unit = runBlocking {
        coEvery { tmdbClient.findMovieById(1917) } returns searchItem(1917, "Who Killed Bambi?")
        coEvery { tmdbClient.searchMovies("1917") } returns listOf(
            searchItem(530915, "1917"),
            searchItem(1917, "Who Killed Bambi?"),
            searchItem(547729, "1917"),
        )

        val results = movieService.searchMovies("1917")

        assertEquals(listOf(1917, 530915, 547729), results.map { it.id })
    }

    @Test
    fun `searchMovies falls back to title results when a numeric query is not a tmdb id`(): Unit = runBlocking {
        coEvery { tmdbClient.findMovieById(999999999) } returns null
        coEvery { tmdbClient.searchMovies("999999999") } returns listOf(searchItem(1035281, "999.999.999"))

        assertEquals(listOf(1035281), movieService.searchMovies("999999999").map { it.id })
    }

    @Test
    fun `searchMovies returns nothing for a blank query without calling TMDB`(): Unit = runBlocking {
        assertEquals(emptyList(), movieService.searchMovies("   "))
        coVerify(exactly = 0) { tmdbClient.searchMovies(any()) }
        coVerify(exactly = 0) { tmdbClient.findMovieById(any()) }
    }
}
