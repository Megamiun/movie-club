package br.com.gabryel.movieclub.db.repositories

import br.com.gabryel.movieclub.db.repositories.dto.TmdbEpisodeMetadata
import br.com.gabryel.movieclub.db.repositories.exposed.ExposedEpisodeRepository
import br.com.gabryel.movieclub.db.repositories.exposed.ExposedSeasonRepository
import br.com.gabryel.movieclub.db.tables.Clubs
import br.com.gabryel.movieclub.db.tables.Episodes
import br.com.gabryel.movieclub.db.tables.MeetingEpisodes
import br.com.gabryel.movieclub.db.tables.Meetings
import br.com.gabryel.movieclub.db.tables.MemberEpisodeReviews
import br.com.gabryel.movieclub.db.tables.MemberSeasonReviews
import br.com.gabryel.movieclub.db.tables.Members
import br.com.gabryel.movieclub.db.tables.RatingOptions
import br.com.gabryel.movieclub.db.tables.RatingScales
import br.com.gabryel.movieclub.db.tables.Seasons
import br.com.gabryel.movieclub.db.tables.Series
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
import kotlin.test.assertFails
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.uuid.Uuid

/** Verifies Season/Episode's global dedup and the [MeetingEpisodes] join letting multiple clubs independently
 * schedule the same global episode -- needs a real Postgres, like [ClubRepositoryIntegrationTest]. */
class SeasonAndEpisodeRepositoryIntegrationTest {
    companion object {
        init {
            TestDatabase.startFresh()
        }
    }

    private val seasonRepository = ExposedSeasonRepository()
    private val episodeRepository = ExposedEpisodeRepository()
    private val seriesIds = mutableListOf<Uuid>()
    private val clubIds = mutableListOf<Uuid>()
    private val memberIds = mutableListOf<Uuid>()

    @AfterTest
    fun cleanUp() {
        transaction {
            val seasonIds = Seasons.selectAll().where { Seasons.seriesId inList seriesIds }.map { it[Seasons.id] }
            val episodeIds = Episodes.selectAll().where { Episodes.seasonId inList seasonIds }.map { it[Episodes.id] }
            val meetingIds = Meetings.selectAll().where { Meetings.clubId inList clubIds }.map { it[Meetings.id] }
            MemberEpisodeReviews.deleteWhere { episodeId inList episodeIds }
            MeetingEpisodes.deleteWhere { episodeId inList episodeIds }
            Episodes.deleteWhere { id inList episodeIds }
            MemberSeasonReviews.deleteWhere { seasonId inList seasonIds }
            Seasons.deleteWhere { id inList seasonIds }
            Series.deleteWhere { id inList seriesIds }
            Meetings.deleteWhere { id inList meetingIds }
            val scaleIds = RatingScales.selectAll().where { RatingScales.clubId inList clubIds }.map { it[RatingScales.id] }
            RatingOptions.deleteWhere { scaleId inList scaleIds }
            RatingScales.deleteWhere { clubId inList clubIds }
            Clubs.deleteWhere { id inList clubIds }
            Members.deleteWhere { id inList memberIds }
        }
    }

    @Test
    fun `creating the same season number twice returns the same global row`() {
        val series = newSeries()

        val first = seasonRepository.create(series, 1, "Season 1")
        val second = seasonRepository.create(series, 1, "A different title, ignored on the second call")

        assertEquals(first.id, second.id)
        assertEquals("Season 1", second.title, "the existing row wins -- the second call's title is not applied")
    }

    @Test
    fun `two different series each get their own season 1 without colliding`() {
        val seriesA = newSeries()
        val seriesB = newSeries()

        val seasonA = seasonRepository.create(seriesA, 1)
        val seasonB = seasonRepository.create(seriesB, 1)

        assertNotEquals(seasonA.id, seasonB.id)
    }

    @Test
    fun `creating the same episode number twice returns the same global row`() {
        val season = seasonRepository.create(newSeries(), 1)

        val first = episodeRepository.create(season.id, 1, "Pilot")
        val second = episodeRepository.create(season.id, 1, "Ignored title")

        assertEquals(first.id, second.id)
    }

    @Test
    fun `assignToMeeting is idempotent`() {
        val season = seasonRepository.create(newSeries(), 1)
        val episode = episodeRepository.create(season.id, 1, "Pilot")
        val meeting = newMeeting()

        episodeRepository.assignToMeeting(episode.id, meeting)
        episodeRepository.assignToMeeting(episode.id, meeting)

        val assignmentCount = transaction {
            MeetingEpisodes.selectAll().where { MeetingEpisodes.episodeId eq episode.id }.count()
        }
        assertEquals(1, assignmentCount, "assigning the same episode to the same meeting twice must not duplicate")
    }

    @Test
    fun `assignToMeetings adds what's missing to each meeting and returns only that`() {
        val season = seasonRepository.create(newSeries(), 1)
        val (first, second, third) = (1..3).map { episodeRepository.create(season.id, it).id }
        val meetingA = newMeeting()
        val meetingB = newMeeting()
        episodeRepository.assignToMeeting(first, meetingA)

        val added = episodeRepository.assignToMeetings(
            mapOf(meetingA to listOf(first, second), meetingB to listOf(third, third)),
        )

        assertEquals(mapOf(meetingA to listOf(second), meetingB to listOf(third)), added)
        assertEquals(listOf(first, second), episodeRepository.listByMeeting(meetingA).map { it.id })
        assertEquals(listOf(third), episodeRepository.listByMeeting(meetingB).map { it.id })
    }

    @Test
    fun `assignToMeetings adds nothing when one of the meetings doesn't exist`() {
        val season = seasonRepository.create(newSeries(), 1)
        val episode = episodeRepository.create(season.id, 1)
        val meeting = newMeeting()

        assertFails {
            episodeRepository.assignToMeetings(
                mapOf(meeting to listOf(episode.id), Uuid.random() to listOf(episode.id)),
            )
        }

        assertEquals(emptyList(), episodeRepository.listByMeeting(meeting))
    }

    @Test
    fun `findByIds leaves out unknown ids`() {
        val season = seasonRepository.create(newSeries(), 1)
        val episode = episodeRepository.create(season.id, 1)

        assertEquals(listOf(episode.id), episodeRepository.findByIds(listOf(episode.id, Uuid.random())).map { it.id })
        assertEquals(emptyList(), episodeRepository.findByIds(emptyList()))
    }

    @Test
    fun `two clubs independently assign the same global episode to two different meetings`() {
        val season = seasonRepository.create(newSeries(), 1)
        val episode = episodeRepository.create(season.id, 1, "Pilot")
        val meetingA = newMeeting()
        val meetingB = newMeeting()

        episodeRepository.assignToMeeting(episode.id, meetingA)
        episodeRepository.assignToMeeting(episode.id, meetingB)

        assertTrue(episodeRepository.listByMeeting(meetingA).any { it.id == episode.id })
        assertTrue(episodeRepository.listByMeeting(meetingB).any { it.id == episode.id })
    }

    @Test
    fun `unassignFromMeeting removes only that meeting's assignment`() {
        val season = seasonRepository.create(newSeries(), 1)
        val episode = episodeRepository.create(season.id, 1, "Pilot")
        val meetingA = newMeeting()
        val meetingB = newMeeting()
        episodeRepository.assignToMeeting(episode.id, meetingA)
        episodeRepository.assignToMeeting(episode.id, meetingB)

        episodeRepository.unassignFromMeeting(episode.id, meetingA)

        assertTrue(episodeRepository.listByMeeting(meetingA).none { it.id == episode.id })
        assertTrue(episodeRepository.listByMeeting(meetingB).any { it.id == episode.id })
    }

    @Test
    fun `findNextUnscheduled returns the earliest episode not yet scheduled to any of the club's meetings`() {
        val series = newSeries()
        val season1 = seasonRepository.create(series, 1)
        val season2 = seasonRepository.create(series, 2)
        val episode1 = episodeRepository.create(season1.id, 1, "Pilot")
        episodeRepository.create(season1.id, 2, "Episode 2")
        episodeRepository.create(season2.id, 1, "Season 2 Premiere")
        val clubId = IntegrationFixtures.insertClub().also { clubIds.add(it) }
        episodeRepository.assignToMeeting(episode1.id, IntegrationFixtures.insertMeeting(clubId))

        val next = episodeRepository.findNextUnscheduled(clubId, series)

        assertEquals(2, next?.number, "episode 1 is already scheduled, so season 1's episode 2 is next")
        assertEquals(season1.id, next?.seasonId)
    }

    @Test
    fun `listUnderwaySeriesIds lists started series with regular episodes left, per club`() {
        val clubId = IntegrationFixtures.insertClub().also { clubIds.add(it) }
        val otherClubId = IntegrationFixtures.insertClub().also { clubIds.add(it) }
        val meetingId = IntegrationFixtures.insertMeeting(clubId)
        val underway = newSeries()
        val underwaySeason = seasonRepository.create(underway, 1)
        episodeRepository.assignToMeeting(episodeRepository.create(underwaySeason.id, 1, "Pilot").id, meetingId)
        episodeRepository.create(underwaySeason.id, 2, "Episode 2")
        val finished = newSeries()
        episodeRepository.create(seasonRepository.create(finished, 0).id, 1, "Behind the Scenes")
        val finale = episodeRepository.create(seasonRepository.create(finished, 1).id, 1, "Finale")
        episodeRepository.assignToMeeting(finale.id, meetingId)
        val notStarted = newSeries()
        episodeRepository.create(seasonRepository.create(notStarted, 1).id, 1, "Pilot")

        assertEquals(listOf(underway), episodeRepository.listUnderwaySeriesIds(clubId))
        assertEquals(emptyList(), episodeRepository.listUnderwaySeriesIds(otherClubId))
    }

    @Test
    fun `findNextUnscheduled leaves specials for last`() {
        val series = newSeries()
        val special = episodeRepository.create(seasonRepository.create(series, 0).id, 1, "Behind the Scenes")
        val pilot = episodeRepository.create(seasonRepository.create(series, 1).id, 1, "Pilot")
        val clubId = IntegrationFixtures.insertClub().also { clubIds.add(it) }

        assertEquals(pilot.id, episodeRepository.findNextUnscheduled(clubId, series)?.id)
        episodeRepository.assignToMeeting(pilot.id, IntegrationFixtures.insertMeeting(clubId))
        assertEquals(special.id, episodeRepository.findNextUnscheduled(clubId, series)?.id)
    }

    @Test
    fun `findNextUnscheduled returns null once every known episode has been scheduled`() {
        val series = newSeries()
        val season = seasonRepository.create(series, 1)
        val episode = episodeRepository.create(season.id, 1, "Pilot")
        val clubId = IntegrationFixtures.insertClub().also { clubIds.add(it) }
        episodeRepository.assignToMeeting(episode.id, IntegrationFixtures.insertMeeting(clubId))

        assertEquals(null, episodeRepository.findNextUnscheduled(clubId, series))
    }

    @Test
    fun `findNextUnscheduled is scoped per club -- another club's scheduling doesn't count`() {
        val series = newSeries()
        val season = seasonRepository.create(series, 1)
        val episode = episodeRepository.create(season.id, 1, "Pilot")
        val clubA = IntegrationFixtures.insertClub().also { clubIds.add(it) }
        val clubB = IntegrationFixtures.insertClub().also { clubIds.add(it) }
        episodeRepository.assignToMeeting(episode.id, IntegrationFixtures.insertMeeting(clubA))

        val next = episodeRepository.findNextUnscheduled(clubB, series)

        assertEquals(episode.id, next?.id, "club B hasn't scheduled this episode itself, so it's still next for them")
    }

    @Test
    fun `listByMeeting orders episodes by number, not air date`() {
        val season = seasonRepository.create(newSeries(), 1)
        val meeting = newMeeting()
        val episode1 = episodeRepository.create(season.id, 1, "First")
        val episode2 = episodeRepository.create(season.id, 2, "Second")
        val episode3 = episodeRepository.create(season.id, 3, "Third")
        episodeRepository.updateTmdbMetadata(episode1.id, TmdbEpisodeMetadata(airDate = LocalDate(2020, 3, 1)))
        episodeRepository.updateTmdbMetadata(episode2.id, TmdbEpisodeMetadata(airDate = LocalDate(2020, 1, 1)))
        episodeRepository.updateTmdbMetadata(episode3.id, TmdbEpisodeMetadata(airDate = LocalDate(2020, 2, 1)))
        episodeRepository.assignToMeeting(episode3.id, meeting)
        episodeRepository.assignToMeeting(episode1.id, meeting)
        episodeRepository.assignToMeeting(episode2.id, meeting)

        val expected = listOf(episode1.id, episode2.id, episode3.id)
        assertEquals(expected, episodeRepository.listByMeeting(meeting).map { it.id })
        assertEquals(expected, episodeRepository.listByMeetings(listOf(meeting)).getValue(meeting).map { it.id })
    }

    @Test
    fun `listByMeeting keeps each series together`() {
        val seasonA = seasonRepository.create(newSeries(), 1)
        val seasonB = seasonRepository.create(newSeries(), 1)
        val meeting = newMeeting()
        listOf(seasonA, seasonB).forEach { season ->
            (1..2).forEach { number ->
                episodeRepository.assignToMeeting(episodeRepository.create(season.id, number, "Episode").id, meeting)
            }
        }

        val result = episodeRepository.listByMeeting(meeting)

        assertEquals(listOf(1, 2, 1, 2), result.map { it.number })
        assertEquals(2, result.take(2).map { it.seasonId }.count { it == result.first().seasonId })
    }

    @Test
    fun `listByMeeting orders episodes without air dates by number`() {
        val season = seasonRepository.create(newSeries(), 1)
        val meeting = newMeeting()
        val episode2 = episodeRepository.create(season.id, 2, "Second")
        val episode1 = episodeRepository.create(season.id, 1, "First")
        episodeRepository.assignToMeeting(episode2.id, meeting)
        episodeRepository.assignToMeeting(episode1.id, meeting)

        val result = episodeRepository.listByMeeting(meeting)

        assertEquals(listOf(episode1.id, episode2.id), result.map { it.id })
    }

    @Test
    fun `listByMeetings returns every episode across all the given meetings, grouped by meeting`() {
        val season = seasonRepository.create(newSeries(), 1)
        val episodeA = episodeRepository.create(season.id, 1, "Pilot")
        val episodeB = episodeRepository.create(season.id, 2, "Episode 2")
        val meetingA = newMeeting()
        val meetingB = newMeeting()
        episodeRepository.assignToMeeting(episodeA.id, meetingA)
        episodeRepository.assignToMeeting(episodeB.id, meetingB)

        val result = episodeRepository.listByMeetings(listOf(meetingA, meetingB))

        assertEquals(listOf(episodeA.id), result[meetingA]?.map { it.id })
        assertEquals(listOf(episodeB.id), result[meetingB]?.map { it.id })
    }

    @Test
    fun `listByMeetings returns nothing for an empty meeting id list`() {
        assertEquals(emptyMap(), episodeRepository.listByMeetings(emptyList()))
    }

    @Test
    fun `listReviewsByEpisodes returns every review across all the given episodes, in one batch`() {
        val season = seasonRepository.create(newSeries(), 1)
        val episodeA = episodeRepository.create(season.id, 1, "Pilot")
        val episodeB = episodeRepository.create(season.id, 2, "Episode 2")
        val member = newMember()
        episodeRepository.upsertReview(episodeA.id, member, comment = "great pilot")
        episodeRepository.upsertReview(episodeB.id, member, comment = "solid follow-up")

        val result = episodeRepository.listReviewsByEpisodes(listOf(episodeA.id, episodeB.id))

        assertEquals(setOf("great pilot", "solid follow-up"), result.map { it.comment }.toSet())
    }

    @Test
    fun `listReviewsByEpisodes returns nothing for an empty episode id list`() {
        assertEquals(emptyList(), episodeRepository.listReviewsByEpisodes(emptyList()))
    }

    @Test
    fun `updateReviewQuality creates a review row when none exists yet`() {
        val season = seasonRepository.create(newSeries(), 1)
        val episode = episodeRepository.create(season.id, 1, "Pilot")
        val member = newMember()
        val option = newQualityOptionId()

        episodeRepository.updateReviewQuality(episode.id, member, option)

        assertEquals(option, episodeRepository.findReview(episode.id, member)?.qualityOptionId)
    }

    @Test
    fun `updateReviewQuality leaves sentiment and comment untouched`() {
        val season = seasonRepository.create(newSeries(), 1)
        val episode = episodeRepository.create(season.id, 1, "Pilot")
        val member = newMember()
        val sentimentOption = newQualityOptionId()
        episodeRepository.upsertReview(episode.id, member, sentimentOptionId = sentimentOption, comment = "great pilot")
        val qualityOption = newQualityOptionId()

        episodeRepository.updateReviewQuality(episode.id, member, qualityOption)
        val review = episodeRepository.findReview(episode.id, member)

        assertEquals(qualityOption, review?.qualityOptionId)
        assertEquals(sentimentOption, review?.sentimentOptionId)
        assertEquals("great pilot", review?.comment)
    }

    @Test
    fun `updateReviewSentiment leaves quality and comment untouched`() {
        val season = seasonRepository.create(newSeries(), 1)
        val episode = episodeRepository.create(season.id, 1, "Pilot")
        val member = newMember()
        val qualityOption = newQualityOptionId()
        episodeRepository.upsertReview(episode.id, member, qualityOptionId = qualityOption, comment = "great pilot")
        val sentimentOption = newQualityOptionId()

        episodeRepository.updateReviewSentiment(episode.id, member, sentimentOption)
        val review = episodeRepository.findReview(episode.id, member)

        assertEquals(sentimentOption, review?.sentimentOptionId)
        assertEquals(qualityOption, review?.qualityOptionId)
        assertEquals("great pilot", review?.comment)
    }

    @Test
    fun `updateReviewQuality and updateReviewSentiment fired concurrently for a new review never lose either field`() {
        val season = seasonRepository.create(newSeries(), 1)
        val episode = episodeRepository.create(season.id, 1, "Pilot")
        val member = newMember()
        val qualityOption = newQualityOptionId()
        val sentimentOption = newQualityOptionId()
        val ready = CyclicBarrier(2)

        val qualityThread = Thread {
            ready.await()
            episodeRepository.updateReviewQuality(episode.id, member, qualityOption)
        }
        val sentimentThread = Thread {
            ready.await()
            episodeRepository.updateReviewSentiment(episode.id, member, sentimentOption)
        }
        qualityThread.start()
        sentimentThread.start()
        qualityThread.join()
        sentimentThread.join()

        val review = episodeRepository.findReview(episode.id, member)
        assertEquals(qualityOption, review?.qualityOptionId)
        assertEquals(sentimentOption, review?.sentimentOptionId)
    }

    @Test
    fun `updateReviewQuality with null clears only the quality rating`() {
        val season = seasonRepository.create(newSeries(), 1)
        val episode = episodeRepository.create(season.id, 1, "Pilot")
        val member = newMember()
        val qualityOption = newQualityOptionId()
        val sentimentOption = newQualityOptionId()
        episodeRepository.upsertReview(episode.id, member, qualityOption, sentimentOption, "great pilot")

        episodeRepository.updateReviewQuality(episode.id, member, null)
        val review = episodeRepository.findReview(episode.id, member)

        assertNull(review?.qualityOptionId)
        assertEquals(sentimentOption, review?.sentimentOptionId)
        assertEquals("great pilot", review?.comment)
    }

    @Test
    fun `findSeriesImdbIds resolves every episode's parent series imdb id, in one batch`() {
        val seriesId = newSeries()
        val seriesImdbId = transaction { Series.selectAll().where { Series.id eq seriesId }.single()[Series.imdbId] }
        val season = seasonRepository.create(seriesId, 1)
        val episodeA = episodeRepository.create(season.id, 1, "Pilot")
        val episodeB = episodeRepository.create(season.id, 2, "Episode 2")

        val result = episodeRepository.findSeriesImdbIds(listOf(episodeA.id, episodeB.id))

        assertEquals(mapOf(episodeA.id to seriesImdbId, episodeB.id to seriesImdbId), result)
    }

    @Test
    fun `findSeriesImdbIds returns nothing for an empty episode id list`() {
        assertEquals(emptyMap(), episodeRepository.findSeriesImdbIds(emptyList()))
    }

    private fun newSeries() = IntegrationFixtures.insertSeries().also { seriesIds.add(it) }

    private fun newMeeting(): Uuid {
        val clubId = IntegrationFixtures.insertClub().also { clubIds.add(it) }
        return IntegrationFixtures.insertMeeting(clubId)
    }

    private fun newMember() = IntegrationFixtures.insertMember().also { memberIds.add(it) }

    private fun newQualityOptionId(): Uuid {
        val clubId = IntegrationFixtures.insertClub().also { clubIds.add(it) }
        return IntegrationFixtures.insertRatingOption(clubId)
    }
}
