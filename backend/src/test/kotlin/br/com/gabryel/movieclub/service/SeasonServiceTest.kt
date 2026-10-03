package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.ClubRole.MEMBER
import br.com.gabryel.movieclub.db.DisplayTitlePreference.ORIGINAL
import br.com.gabryel.movieclub.db.EntityType.SEASON_REVIEW
import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.repositories.SeasonRepository
import br.com.gabryel.movieclub.db.repositories.SeriesRepository
import br.com.gabryel.movieclub.db.repositories.dto.ClubMembershipRow
import br.com.gabryel.movieclub.db.repositories.dto.SeasonReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.SeasonRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesRow
import br.com.gabryel.movieclub.db.repositories.dto.Translation
import br.com.gabryel.movieclub.exception.ForbiddenException
import br.com.gabryel.movieclub.exception.NotFoundException
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.time.Clock
import kotlin.uuid.Uuid

class SeasonServiceTest {
    private val seasonRepository = mockk<SeasonRepository>()
    private val seriesRepository = mockk<SeriesRepository>()
    private val clubService = mockk<ClubService>()
    private val auditLogService = mockk<AuditLogService>(relaxed = true)
    private val seasonService = SeasonService(seasonRepository, seriesRepository, clubService, auditLogService)

    private val clubId = Uuid.random()
    private val memberId = Uuid.random()
    private val seriesId = Uuid.random()
    private val globalSeriesId = Uuid.random()

    @Test
    fun `addSeason throws NotFoundException when series is missing`() {
        every { seriesRepository.findById(seriesId) } returns null

        assertFailsWith<NotFoundException> { seasonService.addSeason(seriesId, memberId, 1) }
        verify(exactly = 0) { seasonRepository.create(any(), any(), any()) }
    }

    @Test
    fun `addSeason denies non-members of the series' club`() {
        every { seriesRepository.findById(seriesId) } returns series()
        every { clubService.requireMembership(clubId, memberId) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { seasonService.addSeason(seriesId, memberId, 1) }
    }

    @Test
    fun `addSeason creates a season under the global series`() {
        every { seriesRepository.findById(seriesId) } returns series()
        every { clubService.requireMembership(clubId, memberId) } returns membership()

        val expected = SeasonRow(Uuid.random(), globalSeriesId, 1, "Season 1")
        every { seasonRepository.create(globalSeriesId, 1, "Season 1") } returns expected

        assertEquals(expected, seasonService.addSeason(seriesId, memberId, 1, "Season 1"))
    }

    @Test
    fun `listSiblingSeasons returns every season sharing the parent series, seasonId's own season included`() {
        val seasonId = Uuid.random()
        val siblingId = Uuid.random()
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 3)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        val siblings = listOf(
            SeasonRow(Uuid.random(), globalSeriesId, 1),
            SeasonRow(Uuid.random(), globalSeriesId, 2),
            SeasonRow(seasonId, globalSeriesId, 3),
            SeasonRow(siblingId, globalSeriesId, 4),
        )
        every { seasonRepository.listBySeries(globalSeriesId) } returns siblings

        assertEquals(siblings, seasonService.listSiblingSeasons(seasonId, memberId))
    }

    @Test
    fun `listSiblingSeasons throws ForbiddenException when acting member isn't in any club following the series`() {
        val seasonId = Uuid.random()
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns null

        assertFailsWith<ForbiddenException> { seasonService.listSiblingSeasons(seasonId, memberId) }
    }

    @Test
    fun `rate resolves the club through the season's global series`() {
        val seasonId = Uuid.random()
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()

        val review = SeasonReviewRow(seasonId, memberId, comment = "solid season")
        every { seasonRepository.findReview(seasonId, memberId) } returns null
        every { seasonRepository.upsertReview(seasonId, memberId, comment = "solid season") } returns review

        assertEquals(review, seasonService.rate(seasonId, memberId, comment = "solid season"))
    }

    @Test
    fun `rateQuality only updates the quality rating`() {
        val seasonId = Uuid.random()
        val optionId = Uuid.random()
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } returns Unit
        val review = SeasonReviewRow(seasonId, memberId, qualityOptionId = optionId)
        every { seasonRepository.findReview(seasonId, memberId) } returns null
        every { seasonRepository.updateReviewQuality(seasonId, memberId, optionId) } returns review

        assertEquals(review, seasonService.rateQuality(seasonId, memberId, optionId))
    }

    @Test
    fun `rateQuality logs the qualityOptionId change`() {
        val seasonId = Uuid.random()
        val optionId = Uuid.random()
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } returns Unit
        val review = SeasonReviewRow(seasonId, memberId, qualityOptionId = optionId)
        every { seasonRepository.findReview(seasonId, memberId) } returns null
        every { seasonRepository.updateReviewQuality(seasonId, memberId, optionId) } returns review

        seasonService.rateQuality(seasonId, memberId, optionId)

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = SEASON_REVIEW,
                entityId = seasonId,
                field = "qualityOptionId",
                changedBy = memberId,
                subjectMemberId = memberId,
                oldValue = mapOf("optionId" to null),
                newValue = mapOf("optionId" to optionId.toString()),
            )
        }
    }

    @Test
    fun `rateQuality writes to a different target member's review when one is given`() {
        val seasonId = Uuid.random()
        val optionId = Uuid.random()
        val targetMemberId = Uuid.random()
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { clubService.requireMembership(clubId, targetMemberId) } returns membership(memberId = targetMemberId)
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } returns Unit
        val review = SeasonReviewRow(seasonId, targetMemberId, qualityOptionId = optionId)
        every { seasonRepository.findReview(seasonId, targetMemberId) } returns null
        every { seasonRepository.updateReviewQuality(seasonId, targetMemberId, optionId) } returns review

        assertEquals(review, seasonService.rateQuality(seasonId, memberId, optionId, targetMemberId))
    }

    @Test
    fun `rateQuality throws ForbiddenException when the target member isn't in the club`() {
        val seasonId = Uuid.random()
        val optionId = Uuid.random()
        val targetMemberId = Uuid.random()
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { clubService.requireMembership(clubId, targetMemberId) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { seasonService.rateQuality(seasonId, memberId, optionId, targetMemberId) }
    }

    @Test
    fun `listReviews returns every member's review of the season`() {
        val seasonId = Uuid.random()
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        val reviews = listOf(SeasonReviewRow(seasonId, memberId, comment = "solid season"))
        every { seasonRepository.listReviews(seasonId) } returns reviews

        assertEquals(reviews, seasonService.listReviews(seasonId, memberId))
    }

    @Test
    fun `findReview returns the acting member's existing review`() {
        val seasonId = Uuid.random()
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        val review = SeasonReviewRow(seasonId, memberId, comment = "solid season")
        every { seasonRepository.findReview(seasonId, memberId) } returns review

        assertEquals(review, seasonService.findReview(seasonId, memberId))
    }

    @Test
    fun `findReview returns an all-null placeholder when the acting member hasn't rated yet`() {
        val seasonId = Uuid.random()
        every { seasonRepository.findById(seasonId) } returns SeasonRow(seasonId, globalSeriesId, 1)
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns series()
        every { seasonRepository.findReview(seasonId, memberId) } returns null

        assertEquals(SeasonReviewRow(seasonId, memberId), seasonService.findReview(seasonId, memberId))
    }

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
