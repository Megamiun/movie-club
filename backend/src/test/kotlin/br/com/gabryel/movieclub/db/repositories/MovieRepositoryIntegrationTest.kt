package br.com.gabryel.movieclub.db.repositories

import br.com.gabryel.movieclub.db.repositories.dto.TmdbMovieMetadata
import br.com.gabryel.movieclub.db.repositories.exposed.ExposedMovieRepository
import br.com.gabryel.movieclub.db.tables.ClubMembers
import br.com.gabryel.movieclub.db.tables.Clubs
import br.com.gabryel.movieclub.db.tables.MediaItems
import br.com.gabryel.movieclub.db.tables.MeetingMovies
import br.com.gabryel.movieclub.db.tables.Meetings
import br.com.gabryel.movieclub.db.tables.MemberMovieReviews
import br.com.gabryel.movieclub.db.tables.Members
import br.com.gabryel.movieclub.db.tables.Movies
import br.com.gabryel.movieclub.db.tables.RatingOptions
import br.com.gabryel.movieclub.db.tables.RatingScales
import kotlinx.datetime.LocalDate
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.inList
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.transactions.transaction
import java.util.concurrent.CyclicBarrier
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.uuid.Uuid

/**
 * Verifies the global-catalog-vs-per-meeting-pick split that mocks can't: whether two picks of the same `imdb_id`
 * actually share one row in Postgres, whether a unique constraint/join produces the right data, etc. Talks to a
 * real (fresh, throwaway) Postgres, like [ClubRepositoryIntegrationTest].
 */
class MovieRepositoryIntegrationTest {
    companion object {
        init {
            TestDatabase.startFresh()
        }
    }

    private val movieRepository = ExposedMovieRepository()
    private val clubIds = mutableListOf<Uuid>()
    private val memberIds = mutableListOf<Uuid>()
    private val meetingIds = mutableListOf<Uuid>()
    private val mediaItemIds = mutableListOf<Uuid>()

    @AfterTest
    fun cleanUp() {
        transaction {
            val picks = MeetingMovies.selectAll().where { MeetingMovies.meetingId inList meetingIds }.toList()
            val pickIds = picks.map { it[MeetingMovies.id] }
            val movieIds = picks.map { it[MeetingMovies.movieId] }
            MemberMovieReviews.deleteWhere { movieId inList movieIds }
            MeetingMovies.deleteWhere { id inList pickIds }
            Movies.deleteWhere { id inList movieIds }
            MediaItems.deleteWhere { id inList mediaItemIds }
            Meetings.deleteWhere { id inList meetingIds }
            val scaleIds = RatingScales.selectAll().where { RatingScales.clubId inList clubIds }.map { it[RatingScales.id] }
            RatingOptions.deleteWhere { scaleId inList scaleIds }
            RatingScales.deleteWhere { clubId inList clubIds }
            ClubMembers.deleteWhere { clubId inList clubIds }
            Clubs.deleteWhere { id inList clubIds }
            Members.deleteWhere { id inList memberIds }
        }
    }

    @Test
    fun `two meetings picking the same imdb_id share one global catalog row`() {
        val member = newMember()
        val meetingA = newMeeting()
        val meetingB = newMeeting()

        val pickA = movieRepository.create(meetingA, member, "tt2911666", metadata())
        val pickB = movieRepository.create(meetingB, member, "tt2911666", metadata())

        val catalogRowCount = transaction { Movies.selectAll().where { Movies.imdbId eq "tt2911666" }.count() }

        assertNotEquals(pickA.id, pickB.id, "each meeting's pick should be its own row")
        assertEquals(1, catalogRowCount, "only one global catalog row should exist for a shared imdb_id")
    }

    @Test
    fun `refreshing metadata from one pick updates the shared catalog row for every pick`() {
        val member = newMember()
        val meetingA = newMeeting()
        val meetingB = newMeeting()
        val pickA = movieRepository.create(meetingA, member, "tt2911666", metadata(originalTitle = "Old Title"))
        val pickB = movieRepository.create(meetingB, member, "tt2911666", metadata(originalTitle = "Old Title"))

        movieRepository.updateTmdbMetadata(pickA.id, metadata(originalTitle = "John Wick"))

        assertEquals("John Wick", movieRepository.findById(pickA.id)!!.originalTitle)
        assertEquals("John Wick", movieRepository.findById(pickB.id)!!.originalTitle, "the other club's pick shares the same catalog row")
    }

    @Test
    fun `deleting a pick leaves the shared catalog row and other picks intact`() {
        val member = newMember()
        val meetingA = newMeeting()
        val meetingB = newMeeting()
        val pickA = movieRepository.create(meetingA, member, "tt2911666", metadata())
        val pickB = movieRepository.create(meetingB, member, "tt2911666", metadata())

        movieRepository.delete(pickA.id)

        assertNull(movieRepository.findById(pickA.id))
        assertEquals(pickB.id, movieRepository.findById(pickB.id)?.id)
        val catalogRowCount = transaction { Movies.selectAll().where { Movies.imdbId eq "tt2911666" }.count() }

        assertEquals(1, catalogRowCount, "the shared catalog row must survive deleting just one pick")
    }

    @Test
    fun `deleting a pick leaves its reviews intact, and a later pick of the same movie sees them`() {
        // The actual fix this change exists for: moving a movie to the watchlist and back used to lose every
        // rating/comment, because deleting a pick cascade-deleted its reviews. Reviews now key off the global
        // movie (see MovieRow.globalMovieId), so deleting the pick that created them must not touch them at all.
        val member = newMember()
        val meetingA = newMeeting()
        val meetingB = newMeeting()
        val pickA = movieRepository.create(meetingA, member, "tt2911666", metadata())
        movieRepository.upsertReview(pickA.globalMovieId, member, comment = "loved it")

        movieRepository.delete(pickA.id)
        val pickB = movieRepository.create(meetingB, member, "tt2911666", metadata())

        assertEquals(pickA.globalMovieId, pickB.globalMovieId, "re-picking the same imdb_id resolves to the same catalog row")
        assertEquals("loved it", movieRepository.findReview(pickB.globalMovieId, member)?.comment)
    }

    @Test
    fun `findById resolves posterUrl through the linked MediaItem`() {
        val member = newMember()
        val meeting = newMeeting()
        val mediaItemId = newMediaItem("https://image.tmdb.org/t/p/w500/poster.jpg")

        val pick = movieRepository.create(meeting, member, "tt2911666", metadata(), mediaItemId)

        assertEquals("https://image.tmdb.org/t/p/w500/poster.jpg", movieRepository.findById(pick.id)?.posterUrl)
    }

    @Test
    fun `findById has a null posterUrl when there is no linked MediaItem`() {
        val member = newMember()
        val meeting = newMeeting()

        val pick = movieRepository.create(meeting, member, "tt2911666", metadata())

        assertNull(movieRepository.findById(pick.id)?.posterUrl)
    }

    @Test
    fun `upsertReview round-trips through the global movie id`() {
        val member = newMember()
        val meeting = newMeeting()
        val pick = movieRepository.create(meeting, member, "tt2911666", metadata())

        movieRepository.upsertReview(pick.globalMovieId, member, comment = "great rewatch")
        val review = movieRepository.findReview(pick.globalMovieId, member)

        assertEquals("great rewatch", review?.comment)
    }

    @Test
    fun `updateReviewQuality creates a review row when none exists yet`() {
        val member = newMember()
        val meeting = newMeeting()
        val pick = movieRepository.create(meeting, member, "tt2911666", metadata())
        val option = newQualityOptionId()

        movieRepository.updateReviewQuality(pick.globalMovieId, member, option)

        assertEquals(option, movieRepository.findReview(pick.globalMovieId, member)?.qualityOptionId)
    }

    @Test
    fun `updateReviewQuality leaves sentiment and comment untouched`() {
        val member = newMember()
        val meeting = newMeeting()
        val pick = movieRepository.create(meeting, member, "tt2911666", metadata())
        val sentimentOption = newQualityOptionId()
        movieRepository.upsertReview(pick.globalMovieId, member, sentimentOptionId = sentimentOption, comment = "great rewatch")
        val qualityOption = newQualityOptionId()

        movieRepository.updateReviewQuality(pick.globalMovieId, member, qualityOption)
        val review = movieRepository.findReview(pick.globalMovieId, member)

        assertEquals(qualityOption, review?.qualityOptionId)
        assertEquals(sentimentOption, review?.sentimentOptionId)
        assertEquals("great rewatch", review?.comment)
    }

    @Test
    fun `updateReviewSentiment leaves quality and comment untouched`() {
        val member = newMember()
        val meeting = newMeeting()
        val pick = movieRepository.create(meeting, member, "tt2911666", metadata())
        val qualityOption = newQualityOptionId()
        movieRepository.upsertReview(pick.globalMovieId, member, qualityOptionId = qualityOption, comment = "great rewatch")
        val sentimentOption = newQualityOptionId()

        movieRepository.updateReviewSentiment(pick.globalMovieId, member, sentimentOption)
        val review = movieRepository.findReview(pick.globalMovieId, member)

        assertEquals(sentimentOption, review?.sentimentOptionId)
        assertEquals(qualityOption, review?.qualityOptionId)
        assertEquals("great rewatch", review?.comment)
    }

    @Test
    fun `updateReviewQuality and updateReviewSentiment fired concurrently for a new review never lose either field`() {
        val member = newMember()
        val meeting = newMeeting()
        val pick = movieRepository.create(meeting, member, "tt2911666", metadata())
        val qualityOption = newQualityOptionId()
        val sentimentOption = newQualityOptionId()
        val ready = CyclicBarrier(2)

        val qualityThread = Thread {
            ready.await()
            movieRepository.updateReviewQuality(pick.globalMovieId, member, qualityOption)
        }
        val sentimentThread = Thread {
            ready.await()
            movieRepository.updateReviewSentiment(pick.globalMovieId, member, sentimentOption)
        }
        qualityThread.start()
        sentimentThread.start()
        qualityThread.join()
        sentimentThread.join()

        val review = movieRepository.findReview(pick.globalMovieId, member)
        assertEquals(qualityOption, review?.qualityOptionId)
        assertEquals(sentimentOption, review?.sentimentOptionId)
    }

    @Test
    fun `updateReviewQuality with null clears only the quality rating`() {
        val member = newMember()
        val meeting = newMeeting()
        val pick = movieRepository.create(meeting, member, "tt2911666", metadata())
        val qualityOption = newQualityOptionId()
        val sentimentOption = newQualityOptionId()
        movieRepository.upsertReview(pick.globalMovieId, member, qualityOption, sentimentOption, "great rewatch")

        movieRepository.updateReviewQuality(pick.globalMovieId, member, null)
        val review = movieRepository.findReview(pick.globalMovieId, member)

        assertNull(review?.qualityOptionId)
        assertEquals(sentimentOption, review?.sentimentOptionId)
        assertEquals("great rewatch", review?.comment)
    }

    @Test
    fun `listByMeeting orders picks by release date, not insertion order`() {
        val member = newMember()
        val meeting = newMeeting()
        // Added newest-first on purpose -- if this came back in insertion order, the release-date assertion below
        // would fail even if the ordering code were accidentally removed.
        val newest = movieRepository.create(meeting, member, "tt2911666", metadata(releaseDate = LocalDate(2014, 10, 24)))
        val oldest = movieRepository.create(
            meeting,
            member,
            "tt0068646",
            metadata(originalTitle = "The Godfather", releaseDate = LocalDate(1972, 3, 24)),
        )
        val middle = movieRepository.create(
            meeting,
            member,
            "tt0111161",
            metadata(originalTitle = "The Shawshank Redemption", releaseDate = LocalDate(1994, 9, 23)),
        )

        val result = movieRepository.listByMeeting(meeting)

        assertEquals(listOf(oldest.id, middle.id, newest.id), result.map { it.id })
    }

    @Test
    fun `listByMeeting falls back to original title when release date is missing or tied`() {
        val member = newMember()
        val meeting = newMeeting()
        val zebra = movieRepository.create(meeting, member, "tt2911666", metadata(originalTitle = "Zebra"))
        val apple = movieRepository.create(meeting, member, "tt0111161", metadata(originalTitle = "apple"))

        val result = movieRepository.listByMeeting(meeting)

        assertEquals(listOf(apple.id, zebra.id), result.map { it.id })
    }

    @Test
    fun `listByMeetings returns every pick across all the given meetings, in one batch`() {
        val member = newMember()
        val meetingA = newMeeting()
        val meetingB = newMeeting()
        val pickA = movieRepository.create(meetingA, member, "tt2911666", metadata())
        val pickB = movieRepository.create(meetingB, member, "tt0111161", metadata(originalTitle = "The Shawshank Redemption"))

        val result = movieRepository.listByMeetings(listOf(meetingA, meetingB))

        assertEquals(setOf(pickA.id, pickB.id), result.map { it.id }.toSet())
        assertEquals(meetingA, result.single { it.id == pickA.id }.meetingId)
        assertEquals(meetingB, result.single { it.id == pickB.id }.meetingId)
    }

    @Test
    fun `listByMeetings returns nothing for an empty meeting id list`() {
        assertEquals(emptyList(), movieRepository.listByMeetings(emptyList()))
    }

    @Test
    fun `listReviewsByMovies returns every review across all the given movies, in one batch`() {
        val member = newMember()
        val meeting = newMeeting()
        val pickA = movieRepository.create(meeting, member, "tt2911666", metadata())
        val pickB = movieRepository.create(meeting, member, "tt0111161", metadata(originalTitle = "The Shawshank Redemption"))
        movieRepository.upsertReview(pickA.globalMovieId, member, comment = "loved it")
        movieRepository.upsertReview(pickB.globalMovieId, member, comment = "a classic")

        val result = movieRepository.listReviewsByMovies(listOf(pickA.globalMovieId, pickB.globalMovieId))

        assertEquals(setOf("loved it", "a classic"), result.map { it.comment }.toSet())
    }

    @Test
    fun `listReviewsByMovies returns nothing for an empty movie id list`() {
        assertEquals(emptyList(), movieRepository.listReviewsByMovies(emptyList()))
    }

    private fun metadata(originalTitle: String = "John Wick", releaseDate: LocalDate? = null) = TmdbMovieMetadata(
        tmdbId = "245891",
        originalTitle = originalTitle,
        translations = emptyList(),
        year = releaseDate?.year ?: 2014,
        releaseDate = releaseDate,
        runtimeMinutes = 101,
        genre = listOf("Action"),
        originCountry = listOf("US"),
        productionCountries = listOf("United States of America"),
    )

    private fun newMember() = IntegrationFixtures.insertMember().also { memberIds.add(it) }

    private fun newMeeting(): Uuid {
        val clubId = IntegrationFixtures.insertClub().also { clubIds.add(it) }
        return IntegrationFixtures.insertMeeting(clubId).also { meetingIds.add(it) }
    }

    private fun newQualityOptionId(): Uuid {
        val clubId = IntegrationFixtures.insertClub().also { clubIds.add(it) }
        return IntegrationFixtures.insertRatingOption(clubId)
    }

    private fun newMediaItem(posterUrl: String?) = IntegrationFixtures.insertMediaItem(posterUrl).also { mediaItemIds.add(it) }
}
