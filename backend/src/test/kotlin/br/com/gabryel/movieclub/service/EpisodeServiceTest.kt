package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.ClubRole.MEMBER
import br.com.gabryel.movieclub.db.DisplayTitlePreference.ORIGINAL
import br.com.gabryel.movieclub.db.EntityType.EPISODE_REVIEW
import br.com.gabryel.movieclub.db.EntityType.MEETING_EPISODE
import br.com.gabryel.movieclub.db.MediaItemType.EPISODE
import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.RatingScaleType.SENTIMENT
import br.com.gabryel.movieclub.db.repositories.EpisodeRepository
import br.com.gabryel.movieclub.db.repositories.MediaItemRepository
import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.PersonRepository
import br.com.gabryel.movieclub.db.repositories.SeasonRepository
import br.com.gabryel.movieclub.db.repositories.SeriesRepository
import br.com.gabryel.movieclub.db.repositories.WatchlistRepository
import br.com.gabryel.movieclub.db.repositories.dto.ClubMembershipRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeRow
import br.com.gabryel.movieclub.db.repositories.dto.MediaItemRow
import br.com.gabryel.movieclub.db.repositories.dto.MeetingRow
import br.com.gabryel.movieclub.db.repositories.dto.PersonRow
import br.com.gabryel.movieclub.db.repositories.dto.RefreshCandidateRow
import br.com.gabryel.movieclub.db.repositories.dto.SeasonRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesRow
import br.com.gabryel.movieclub.db.repositories.dto.Translation
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.exception.ForbiddenException
import br.com.gabryel.movieclub.exception.NotFoundException
import br.com.gabryel.movieclub.service.omdb.OmdbClient
import br.com.gabryel.movieclub.service.tmdb.TmdbClient
import br.com.gabryel.movieclub.service.tmdb.TmdbCrewMember
import br.com.gabryel.movieclub.service.tmdb.TmdbEpisodeDetails
import br.com.gabryel.movieclub.service.tmdb.TmdbEpisodeSummary
import br.com.gabryel.movieclub.service.tmdb.TmdbExternalIds
import io.mockk.Runs
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.just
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

class EpisodeServiceTest {
    private val episodeRepository = mockk<EpisodeRepository>()
    private val seasonRepository = mockk<SeasonRepository>()
    private val seriesRepository = mockk<SeriesRepository>()
    private val meetingRepository = mockk<MeetingRepository>()
    private val clubService = mockk<ClubService>()
    private val tmdbClient = mockk<TmdbClient>()
    private val omdbClient = mockk<OmdbClient>()
    private val watchlistRepository = mockk<WatchlistRepository>()
    private val personRepository = mockk<PersonRepository>()
    private val mediaItemRepository = mockk<MediaItemRepository>()
    private val auditLogService = mockk<AuditLogService>(relaxed = true)
    private val episodeService = EpisodeService(
        episodeRepository,
        seasonRepository,
        seriesRepository,
        meetingRepository,
        clubService,
        tmdbClient,
        omdbClient,
        watchlistRepository,
        personRepository,
        mediaItemRepository,
        auditLogService,
    )

    private val clubId = Uuid.random()
    private val memberId = Uuid.random()
    private val seriesId = Uuid.random()
    private val globalSeriesId = Uuid.random()
    private val seasonId = Uuid.random()

    init {
        every { clubService.readScope(any(), any()) } returns ReadScope(null, lazyOf(emptyList()))
        coEvery { omdbClient.getImdbRating(any()) } returns null
    }

    @Test
    fun `addEpisode throws NotFoundException when season is missing`(): Unit =
        runBlocking {
            every { seasonRepository.findById(seasonId) } returns null

            assertFailsWith<NotFoundException> { episodeService.addEpisode(seasonId, memberId, 1) }
        }

    @Test
    fun `addEpisode throws ForbiddenException when acting member isn't in the target meeting's club`(): Unit =
        runBlocking {
            val meetingId = Uuid.random()
            val otherClubId = Uuid.random()
            val created = episode()
            every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
            every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
            every { episodeRepository.create(seasonId, 1, "Pilot") } returns created
            every { episodeRepository.findById(created.id) } returns created

            every {
                meetingRepository.findById(meetingId)
            } returns MeetingRow(meetingId, otherClubId, LocalDate(2026, 1, 5))

            every { clubService.requireMembership(otherClubId, memberId) } throws
                ForbiddenException("Not a member of this club")

            assertFailsWith<ForbiddenException> {
                episodeService.addEpisode(seasonId, memberId, 1, "Pilot", meetingId = meetingId)
            }
        }

    @Test
    fun `addEpisode creates an unscheduled episode without a meeting, ignoring a failed TMDB enrichment`() =
        runBlocking {
            every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
            every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()

            val expected = episode()
            every { episodeRepository.create(seasonId, 1, "Pilot") } returns expected
            every { episodeRepository.findById(expected.id) } returns expected

            assertEquals(expected, episodeService.addEpisode(seasonId, memberId, 1, "Pilot"))
        }

    @Test
    fun `assignToMeeting throws NotFoundException when the episode doesn't exist`() {
        val episodeId = Uuid.random()
        val meetingId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns null

        assertFailsWith<NotFoundException> { episodeService.assignToMeeting(episodeId, memberId, meetingId) }
    }

    @Test
    fun `assignToMeeting inserts the meeting_episodes row when the acting member is in the meeting's club`() {
        val episodeId = Uuid.random()
        val meetingId = Uuid.random()
        val expected = episode(episodeId)
        every { episodeRepository.findById(episodeId) } returns expected
        every { meetingRepository.findById(meetingId) } returns MeetingRow(meetingId, clubId, LocalDate(2026, 1, 5))
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { episodeRepository.listByMeeting(meetingId) } returns emptyList()
        every { episodeRepository.assignToMeeting(episodeId, meetingId) } just Runs

        assertEquals(expected, episodeService.assignToMeeting(episodeId, memberId, meetingId))

        verify { episodeRepository.assignToMeeting(episodeId, meetingId) }
    }

    @Test
    fun `assignToMeeting logs the pick's creation`() {
        val episodeId = Uuid.random()
        val meetingId = Uuid.random()
        val expected = episode(episodeId)
        every { episodeRepository.findById(episodeId) } returns expected
        every { meetingRepository.findById(meetingId) } returns MeetingRow(meetingId, clubId, LocalDate(2026, 1, 5))
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { episodeRepository.listByMeeting(meetingId) } returns emptyList()
        every { episodeRepository.assignToMeeting(episodeId, meetingId) } just Runs

        episodeService.assignToMeeting(episodeId, memberId, meetingId)

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = MEETING_EPISODE,
                entityId = episodeId,
                field = "created",
                changedBy = memberId,
                newValue = mapOf("meetingId" to meetingId.toString()),
            )
        }
    }

    @Test
    fun `assignToMeeting throws BadRequestException when the episode is already in this meeting`() {
        val episodeId = Uuid.random()
        val meetingId = Uuid.random()
        val expected = episode(episodeId)
        every { episodeRepository.findById(episodeId) } returns expected
        every { meetingRepository.findById(meetingId) } returns MeetingRow(meetingId, clubId, LocalDate(2026, 1, 5))
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { episodeRepository.listByMeeting(meetingId) } returns listOf(expected)

        assertFailsWith<BadRequestException> { episodeService.assignToMeeting(episodeId, memberId, meetingId) }
        verify(exactly = 0) { episodeRepository.assignToMeeting(any(), any()) }
    }

    @Test
    fun `schedule follows the series once and logs only the episodes that weren't there yet`() {
        val (first, second) = List(2) { MeetingRow(Uuid.random(), clubId, LocalDate(2026, 1, 5 + it)) }
        val chosenById = Uuid.random()
        val present = episode()
        val added = episode()
        val plan = mapOf(first.id to listOf(present.id), second.id to listOf(added.id))
        every { clubService.requireMembership(clubId, any()) } returns membership()
        every { meetingRepository.listByClub(clubId) } returns listOf(first, second)
        every { episodeRepository.findByIds(listOf(present.id, added.id)) } returns listOf(added, present)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.follow(clubId, chosenById, globalSeriesId) } just Runs
        every { episodeRepository.assignToMeetings(plan) } returns mapOf(second.id to listOf(added.id))

        episodeService.schedule(clubId, memberId, plan, chosenById)

        verify(exactly = 1) { seriesRepository.follow(clubId, chosenById, globalSeriesId) }
        verify(exactly = 1) { episodeRepository.assignToMeetings(plan) }
        verify(exactly = 1) {
            auditLogService.record(
                clubId = clubId,
                entityType = MEETING_EPISODE,
                entityId = any(),
                field = "created",
                changedBy = memberId,
                newValue = any(),
            )
        }
    }

    @Test
    fun `schedule changes nothing when an episode, a meeting or a member doesn't belong`() {
        val meeting = MeetingRow(Uuid.random(), clubId, LocalDate(2026, 1, 5))
        val known = episode()
        val unknownId = Uuid.random()
        val outsiderId = Uuid.random()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.requireMembership(clubId, outsiderId) } throws ForbiddenException("Not a member of this club")
        every { meetingRepository.listByClub(clubId) } returns listOf(meeting)
        every { episodeRepository.findByIds(any()) } returns listOf(known)

        val valid = mapOf(meeting.id to listOf(known.id))
        assertFailsWith<NotFoundException> {
            episodeService.schedule(clubId, memberId, mapOf(meeting.id to listOf(known.id, unknownId)))
        }
        assertFailsWith<NotFoundException> {
            episodeService.schedule(clubId, memberId, valid + (Uuid.random() to listOf(known.id)))
        }
        assertFailsWith<BadRequestException> { episodeService.schedule(clubId, memberId, mapOf(meeting.id to emptyList())) }
        assertFailsWith<ForbiddenException> { episodeService.schedule(clubId, outsiderId, valid) }
        assertFailsWith<ForbiddenException> { episodeService.schedule(clubId, memberId, valid, outsiderId) }

        verify(exactly = 0) { seriesRepository.follow(any(), any(), any()) }
        verify(exactly = 0) { episodeRepository.assignToMeetings(any()) }
    }

    @Test
    fun `assignToMeeting throws ForbiddenException when acting member isn't in the meeting's club`() {
        val episodeId = Uuid.random()
        val meetingId = Uuid.random()
        val otherClubId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { meetingRepository.findById(meetingId) } returns MeetingRow(meetingId, otherClubId, LocalDate(2026, 1, 5))
        every { clubService.requireMembership(otherClubId, memberId) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { episodeService.assignToMeeting(episodeId, memberId, meetingId) }
    }

    @Test
    fun `unassignFromMeeting removes the meeting_episodes row when the acting member is in the meeting's club`() {
        val episodeId = Uuid.random()
        val meetingId = Uuid.random()
        val expected = episode(episodeId)
        every { episodeRepository.findById(episodeId) } returns expected
        every { meetingRepository.findById(meetingId) } returns MeetingRow(meetingId, clubId, LocalDate(2026, 1, 5))
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { episodeRepository.unassignFromMeeting(episodeId, meetingId) } just Runs

        assertEquals(expected, episodeService.unassignFromMeeting(episodeId, memberId, meetingId))

        verify { episodeRepository.unassignFromMeeting(episodeId, meetingId) }
    }

    @Test
    fun `unassignFromMeeting logs the pick's deletion`() {
        val episodeId = Uuid.random()
        val meetingId = Uuid.random()
        val expected = episode(episodeId)
        every { episodeRepository.findById(episodeId) } returns expected
        every { meetingRepository.findById(meetingId) } returns MeetingRow(meetingId, clubId, LocalDate(2026, 1, 5))
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { episodeRepository.unassignFromMeeting(episodeId, meetingId) } just Runs

        episodeService.unassignFromMeeting(episodeId, memberId, meetingId)

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = MEETING_EPISODE,
                entityId = episodeId,
                field = "deleted",
                changedBy = memberId,
                oldValue = mapOf("meetingId" to meetingId.toString()),
            )
        }
    }

    @Test
    fun `refreshMetadata resolves the director's IMDB id via a TMDB person lookup and finds-or-creates their Person row`() = runBlocking {
        val episodeId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { seriesRepository.findGlobalCatalogById(globalSeriesId) } returns
            RefreshCandidateRow(id = globalSeriesId, imdbId = "tt0903747", tmdbId = "1396")
        coEvery { tmdbClient.getEpisodeDetails(1396, 1, 1) } returns TmdbEpisodeDetails(
            name = "Pilot",
            episodeNumber = 1,
            crew = listOf(TmdbCrewMember("Vince Gilligan", "Director", id = 66633)),
        )
        coEvery { tmdbClient.getPersonExternalIds(66633) } returns TmdbExternalIds(imdbId = "nm0316704")
        val directorId = Uuid.random()
        every {
            personRepository.findOrCreate("Vince Gilligan", "66633", "nm0316704")
        } returns PersonRow(directorId, "Vince Gilligan", "nm0316704", "66633")

        val updated = episode(episodeId)
        every {
            episodeRepository.updateTmdbMetadata(episodeId, match { it.directorPersonId == directorId }, null)
        } returns updated

        assertEquals(updated, episodeService.refreshMetadata(episodeId, memberId))
    }

    @Test
    fun `refreshMetadata tolerates a failed director IMDB lookup, still resolving the Person row by TMDB id alone`() = runBlocking {
        val episodeId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { seriesRepository.findGlobalCatalogById(globalSeriesId) } returns
            RefreshCandidateRow(id = globalSeriesId, imdbId = "tt0903747", tmdbId = "1396")
        coEvery { tmdbClient.getEpisodeDetails(1396, 1, 1) } returns TmdbEpisodeDetails(
            name = "Pilot",
            episodeNumber = 1,
            crew = listOf(TmdbCrewMember("Vince Gilligan", "Director", id = 66633)),
        )
        coEvery { tmdbClient.getPersonExternalIds(66633) } throws RuntimeException("TMDB is down")
        val directorId = Uuid.random()
        every {
            personRepository.findOrCreate("Vince Gilligan", "66633", null)
        } returns PersonRow(directorId, "Vince Gilligan", null, "66633")

        val updated = episode(episodeId)
        every {
            episodeRepository.updateTmdbMetadata(episodeId, match { it.directorPersonId == directorId }, null)
        } returns updated

        assertEquals(updated, episodeService.refreshMetadata(episodeId, memberId))
    }

    @Test
    fun `refreshMetadata fetches the episode's own IMDB rating via OMDb once TMDB resolves its imdb_id`() = runBlocking {
        val episodeId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { seriesRepository.findGlobalCatalogById(globalSeriesId) } returns
            RefreshCandidateRow(id = globalSeriesId, imdbId = "tt0903747", tmdbId = "1396")
        coEvery { tmdbClient.getEpisodeDetails(1396, 1, 1) } returns TmdbEpisodeDetails(
            name = "Pilot",
            episodeNumber = 1,
            externalIds = TmdbExternalIds(imdbId = "tt0959621"),
        )
        coEvery { omdbClient.getImdbRating("tt0959621") } returns BigDecimal("8.2")
        val mediaItemId = Uuid.random()
        every {
            mediaItemRepository.findOrCreate(EPISODE, "tt0959621", "Pilot", null, null, null, BigDecimal("8.2"))
        } returns MediaItemRow(mediaItemId, EPISODE, "tt0959621", title = "Pilot", createdAt = Clock.System.now())

        val updated = episode(episodeId)
        every {
            episodeRepository.updateTmdbMetadata(episodeId, match { it.imdbRating == BigDecimal("8.2") }, mediaItemId)
        } returns updated

        assertEquals(updated, episodeService.refreshMetadata(episodeId, memberId))
    }

    @Test
    fun `refreshMetadata never calls OMDb when TMDB has no imdb_id for the episode yet`() = runBlocking {
        val episodeId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { seriesRepository.findGlobalCatalogById(globalSeriesId) } returns
            RefreshCandidateRow(id = globalSeriesId, imdbId = "tt0903747", tmdbId = "1396")
        coEvery { tmdbClient.getEpisodeDetails(1396, 1, 1) } returns TmdbEpisodeDetails(name = "Pilot", episodeNumber = 1)
        every { episodeRepository.updateTmdbMetadata(episodeId, any(), any()) } returns episode(episodeId)

        episodeService.refreshMetadata(episodeId, memberId)

        coVerify(exactly = 0) { omdbClient.getImdbRating(any()) }
    }

    @Test
    fun `refreshMetadata resolves TMDB's own season and episode number via imdb_id when the stored number is OMDb-corrected`() =
        runBlocking {
            // Stored under OMDb's corrected number (4), but TMDB itself still calls this episode 14 -- refreshing
            // must hit TMDB's real 14, not season.number/episode.number=(1,4), which would fetch a different episode.
            val episodeId = Uuid.random()
            every { episodeRepository.findById(episodeId) } returns episode(episodeId).copy(number = 4, imdbId = "tt0618968")
            every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
            every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
            every { seriesRepository.findGlobalCatalogById(globalSeriesId) } returns
                RefreshCandidateRow(id = globalSeriesId, imdbId = "tt0903747", tmdbId = "1396")
            coEvery { tmdbClient.findEpisodeByImdbId("tt0618968") } returns TmdbEpisodeSummary(seasonNumber = 1, episodeNumber = 14)
            coEvery { tmdbClient.getEpisodeDetails(1396, 1, 14) } returns TmdbEpisodeDetails(name = "Gateway Shuffle", episodeNumber = 14)

            val updated = episode(episodeId)
            every { episodeRepository.updateTmdbMetadata(episodeId, any(), any()) } returns updated

            assertEquals(updated, episodeService.refreshMetadata(episodeId, memberId))
            coVerify(exactly = 0) { tmdbClient.getEpisodeDetails(1396, 1, 4) }
        }

    @Test
    fun `refreshMetadata throws when the episode's own imdb_id doesn't resolve via TMDB`(): Unit = runBlocking {
        val episodeId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId).copy(imdbId = "tt0618968")
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { seriesRepository.findGlobalCatalogById(globalSeriesId) } returns
            RefreshCandidateRow(id = globalSeriesId, imdbId = "tt0903747", tmdbId = "1396")
        coEvery { tmdbClient.findEpisodeByImdbId("tt0618968") } returns null

        assertFailsWith<BadRequestException> { episodeService.refreshMetadata(episodeId, memberId) }
    }

    @Test
    fun `listNextSuggestions returns one suggestion per series, skipping series with nothing left to suggest`() {
        val clubId = this.clubId
        val fullyScheduledSeriesGlobalId = Uuid.random()
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { seriesRepository.listByClub(clubId) } returns listOf(
            series(),
            series().copy(globalSeriesId = fullyScheduledSeriesGlobalId, customTitle = "Fully Scheduled Show"),
        )
        every { episodeRepository.findNextUnscheduled(clubId, globalSeriesId) } returns episode()
        every { episodeRepository.findNextUnscheduled(clubId, fullyScheduledSeriesGlobalId) } returns null
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)

        val result = episodeService.listNextSuggestions(clubId, memberId)

        assertEquals(1, result.size)
        assertEquals("Breaking Bad", result.single().series.originalTitle)
        assertEquals(1, result.single().seasonNumber)
    }

    @Test
    fun `listNextSuggestions skips an ended series the club isn't watchlisting`() {
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { seriesRepository.listByClub(clubId) } returns listOf(series().copy(status = "Ended"))
        every { watchlistRepository.existsByClubAndMediaItemImdbId(clubId, "tt0903747") } returns false

        val result = episodeService.listNextSuggestions(clubId, memberId)

        assertEquals(0, result.size)
        verify(exactly = 0) { episodeRepository.findNextUnscheduled(any(), any()) }
    }

    @Test
    fun `listNextSuggestions still suggests an ended series the club is watchlisting`() {
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { seriesRepository.listByClub(clubId) } returns listOf(series().copy(status = "Ended"))
        every { watchlistRepository.existsByClubAndMediaItemImdbId(clubId, "tt0903747") } returns true
        every { episodeRepository.findNextUnscheduled(clubId, globalSeriesId) } returns episode()
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)

        val result = episodeService.listNextSuggestions(clubId, memberId)

        assertEquals(1, result.size)
    }

    @Test
    fun `rate resolves the club through season and the global series`() {
        val episodeId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        val review = EpisodeReviewRow(episodeId, memberId, comment = "good pilot")
        every { episodeRepository.findReview(episodeId, memberId) } returns null
        every { episodeRepository.upsertReview(episodeId, memberId, comment = "good pilot") } returns review

        assertEquals(review, episodeService.rate(episodeId, memberId, comment = "good pilot"))
    }

    @Test
    fun `rateQuality throws BadRequestException when option belongs to sentiment scale`() {
        val episodeId = Uuid.random()
        val optionId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } throws
            BadRequestException("Rating option is not a QUALITY option")

        assertFailsWith<BadRequestException> { episodeService.rateQuality(episodeId, memberId, optionId) }
    }

    @Test
    fun `rateQuality only updates the quality rating`() {
        val episodeId = Uuid.random()
        val optionId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } returns Unit
        val review = EpisodeReviewRow(episodeId, memberId, qualityOptionId = optionId)
        every { episodeRepository.findReview(episodeId, memberId) } returns null
        every { episodeRepository.updateReviewQuality(episodeId, memberId, optionId) } returns review

        assertEquals(review, episodeService.rateQuality(episodeId, memberId, optionId))
    }

    @Test
    fun `rateQuality logs the qualityOptionId change`() {
        val episodeId = Uuid.random()
        val optionId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } returns Unit
        val review = EpisodeReviewRow(episodeId, memberId, qualityOptionId = optionId)
        every { episodeRepository.findReview(episodeId, memberId) } returns null
        every { episodeRepository.updateReviewQuality(episodeId, memberId, optionId) } returns review

        episodeService.rateQuality(episodeId, memberId, optionId)

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = EPISODE_REVIEW,
                entityId = episodeId,
                field = "qualityOptionId",
                changedBy = memberId,
                subjectMemberId = memberId,
                oldValue = mapOf("optionId" to null),
                newValue = mapOf("optionId" to optionId.toString()),
            )
        }
    }

    @Test
    fun `rateSentiment only updates the sentiment rating`() {
        val episodeId = Uuid.random()
        val optionId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { clubService.validateRatingOption(clubId, optionId, SENTIMENT) } returns Unit
        val review = EpisodeReviewRow(episodeId, memberId, sentimentOptionId = optionId)
        every { episodeRepository.findReview(episodeId, memberId) } returns null
        every { episodeRepository.updateReviewSentiment(episodeId, memberId, optionId) } returns review

        assertEquals(review, episodeService.rateSentiment(episodeId, memberId, optionId))
    }

    @Test
    fun `rateQuality writes to a different target member's review when one is given`() {
        val episodeId = Uuid.random()
        val optionId = Uuid.random()
        val targetMemberId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { clubService.requireMembership(clubId, targetMemberId) } returns membership(memberId = targetMemberId)
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } returns Unit
        val review = EpisodeReviewRow(episodeId, targetMemberId, qualityOptionId = optionId)
        every { episodeRepository.findReview(episodeId, targetMemberId) } returns null
        every { episodeRepository.updateReviewQuality(episodeId, targetMemberId, optionId) } returns review

        assertEquals(review, episodeService.rateQuality(episodeId, memberId, optionId, targetMemberId))
    }

    @Test
    fun `rateQuality throws ForbiddenException when the target member isn't in the club`() {
        val episodeId = Uuid.random()
        val optionId = Uuid.random()
        val targetMemberId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { clubService.requireMembership(clubId, targetMemberId) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { episodeService.rateQuality(episodeId, memberId, optionId, targetMemberId) }
    }

    @Test
    fun `findReview returns the acting member's existing review`() {
        val episodeId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        val review = EpisodeReviewRow(episodeId, memberId, comment = "good pilot")
        every { episodeRepository.findReview(episodeId, memberId) } returns review

        assertEquals(review, episodeService.findReview(episodeId, clubId, memberId))
    }

    @Test
    fun `findReview returns an all-null placeholder when the acting member hasn't rated yet`() {
        val episodeId = Uuid.random()
        every { episodeRepository.findById(episodeId) } returns episode(episodeId)
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { episodeRepository.findReview(episodeId, memberId) } returns null

        assertEquals(EpisodeReviewRow(episodeId, memberId), episodeService.findReview(episodeId, clubId, memberId))
    }

    private fun episode(id: Uuid = Uuid.random()) = EpisodeRow(id = id, seasonId = seasonId, number = 1, title = "Pilot")

    private fun membership(memberId: Uuid = this.memberId) = ClubMembershipRow(clubId, memberId, MEMBER, 0, Clock.System.now())

    private fun series() = SeriesRow(
        id = seriesId,
        globalSeriesId = globalSeriesId,
        clubId = clubId,
        chosenById = memberId,
        imdbId = "tt0903747",
        tmdbId = "1396",
        originalTitle = "Breaking Bad",
        translations = listOf(Translation("en", "US", "English", "Breaking Bad")),
        displayTitlePreference = ORIGINAL,
        year = 2008,
        createdAt = Clock.System.now(),
    )
}
