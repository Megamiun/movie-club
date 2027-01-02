package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.ClubRole.MEMBER
import br.com.gabryel.movieclub.db.DisplayTitlePreference.CUSTOM
import br.com.gabryel.movieclub.db.DisplayTitlePreference.LANGUAGE
import br.com.gabryel.movieclub.db.DisplayTitlePreference.ORIGINAL
import br.com.gabryel.movieclub.db.EntityType.SERIES_REVIEW
import br.com.gabryel.movieclub.db.MediaItemType.SERIES
import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.repositories.EpisodeRepository
import br.com.gabryel.movieclub.db.repositories.MediaItemRepository
import br.com.gabryel.movieclub.db.repositories.PersonRepository
import br.com.gabryel.movieclub.db.repositories.SeasonRepository
import br.com.gabryel.movieclub.db.repositories.SeriesRepository
import br.com.gabryel.movieclub.db.repositories.dto.ClubMembershipRow
import br.com.gabryel.movieclub.db.repositories.dto.EpisodeRow
import br.com.gabryel.movieclub.db.repositories.dto.MediaItemRow
import br.com.gabryel.movieclub.db.repositories.dto.SeasonRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesCatalogRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesRow
import br.com.gabryel.movieclub.db.repositories.dto.Translation
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.exception.ForbiddenException
import br.com.gabryel.movieclub.service.omdb.OmdbClient
import br.com.gabryel.movieclub.service.omdb.OmdbSeasonEpisode
import br.com.gabryel.movieclub.service.tmdb.TmdbClient
import br.com.gabryel.movieclub.service.tmdb.TmdbCreator
import br.com.gabryel.movieclub.service.tmdb.TmdbEpisodeDetails
import br.com.gabryel.movieclub.service.tmdb.TmdbExternalIds
import br.com.gabryel.movieclub.service.tmdb.TmdbSeasonDetails
import br.com.gabryel.movieclub.service.tmdb.TmdbSeasonSummary
import br.com.gabryel.movieclub.service.tmdb.TmdbTvDetails
import br.com.gabryel.movieclub.service.tmdb.TmdbTvSearchItem
import br.com.gabryel.movieclub.service.tmdb.TmdbTvSummary
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import java.math.BigDecimal
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.time.Clock
import kotlin.uuid.Uuid

class SeriesServiceTest {
    private val seriesRepository = mockk<SeriesRepository>()
    private val clubService = mockk<ClubService>()
    private val tmdbClient = mockk<TmdbClient>()
    private val omdbClient = mockk<OmdbClient>()
    private val seasonRepository = mockk<SeasonRepository>()
    private val episodeRepository = mockk<EpisodeRepository>()
    private val mediaItemRepository = mockk<MediaItemRepository>()
    private val personRepository = mockk<PersonRepository>()
    private val auditLogService = mockk<AuditLogService>(relaxed = true)
    private val seriesService = SeriesService(
        seriesRepository,
        clubService,
        mediaItemRepository,
        tmdbClient,
        omdbClient,
        seasonRepository,
        episodeRepository,
        personRepository,
        auditLogService,
    )

    private val clubId = Uuid.random()
    private val memberId = Uuid.random()

    init {
        every { clubService.readScope(any(), any()) } returns ReadScope(null, lazyOf(emptyList()))
        coEvery { omdbClient.getImdbRating(any()) } returns null
        every {
            mediaItemRepository.findOrCreate(any(), any(), any(), any(), any(), any(), any())
        } returns mediaItem()
        every { seriesRepository.findByClubAndImdbId(any(), any()) } returns null
    }

    @Test
    fun `addSeries throws BadRequestException when TMDB has no match`(): Unit =
        runBlocking {
            every { clubService.requireMembership(clubId, memberId) } returns membership()
            coEvery { tmdbClient.findTvByImdbId("tt0903747") } returns null

            assertFailsWith<BadRequestException> { seriesService.addSeries(clubId, memberId, "tt0903747") }
        }

    @Test
    fun `addSeries creates a series populated entirely from TMDB`() =
        runBlocking {
            every { clubService.requireMembership(clubId, memberId) } returns membership()
            coEvery { tmdbClient.findTvByImdbId("tt0903747") } returns TmdbTvSummary(id = 1396)
            coEvery { tmdbClient.getTvDetails(1396) } returns
                TmdbTvDetails(
                    originalName = "Breaking Bad",
                    name = "Breaking Bad",
                    firstAirDate = "2008-01-20",
                    externalIds = TmdbExternalIds(imdbId = "tt0903747"),
                )
            val created = series()
            every {
                seriesRepository.create(
                    clubId = clubId,
                    chosenById = memberId,
                    imdbId = "tt0903747",
                    metadata = match {
                        it.tmdbId == "1396" &&
                            it.originalTitle == "Breaking Bad" &&
                            it.translations == emptyList<Translation>() &&
                            it.year == 2008 &&
                            it.genre == emptyList<String>() &&
                            it.originCountry == emptyList<String>() &&
                            it.creatorPersonId == null
                    },
                    mediaItemId = any(),
                )
            } returns created

            assertEquals(created, seriesService.addSeries(clubId, memberId, "tt0903747"))
        }

    @Test
    fun `addSeries throws BadRequestException when the series is already in this club`(): Unit =
        runBlocking {
            every { clubService.requireMembership(clubId, memberId) } returns membership()
            coEvery { tmdbClient.findTvByImdbId("tt0903747") } returns TmdbTvSummary(id = 1396)
            coEvery { tmdbClient.getTvDetails(1396) } returns
                TmdbTvDetails(
                    originalName = "Breaking Bad",
                    name = "Breaking Bad",
                    externalIds = TmdbExternalIds(imdbId = "tt0903747"),
                )
            every { seriesRepository.findByClubAndImdbId(clubId, "tt0903747") } returns series()

            assertFailsWith<BadRequestException> { seriesService.addSeries(clubId, memberId, "tt0903747") }
        }

    @Test
    fun `addSeries also imports the full season and episode catalog`(): Unit =
        runBlocking {
            val seriesId = Uuid.random()
            val globalSeriesId = Uuid.random()
            val seasonId = Uuid.random()
            every { clubService.requireMembership(clubId, memberId) } returns membership()
            coEvery { tmdbClient.findTvByImdbId("tt0903747") } returns TmdbTvSummary(id = 1396)
            coEvery { tmdbClient.getTvDetails(1396) } returns
                TmdbTvDetails(
                    originalName = "Breaking Bad",
                    name = "Breaking Bad",
                    firstAirDate = "2008-01-20",
                    seasons = listOf(TmdbSeasonSummary(1)),
                    externalIds = TmdbExternalIds(imdbId = "tt0903747"),
                )
            val created = series(id = seriesId, globalSeriesId = globalSeriesId)
            every { seriesRepository.create(clubId, memberId, "tt0903747", any(), any()) } returns created
            every { seriesRepository.findById(seriesId) } returns created

            coEvery { omdbClient.getSeasonEpisodes(any(), any()) } returns null
            every { seasonRepository.listBySeries(globalSeriesId) } returns emptyList()
            every { seasonRepository.create(globalSeriesId, 1) } returns SeasonRow(seasonId, globalSeriesId, 1)
            coEvery { tmdbClient.getSeasonDetails(1396, 1) } returns TmdbSeasonDetails(
                seasonNumber = 1,
                episodes = listOf(TmdbEpisodeDetails(name = "Pilot", episodeNumber = 1)),
            )
            every { episodeRepository.listBySeason(seasonId) } returns emptyList()
            every {
                episodeRepository.create(seasonId, 1, "Pilot")
            } returns EpisodeRow(Uuid.random(), seasonId, 1, title = "Pilot")
            every { episodeRepository.updateTmdbMetadata(any(), any()) } answers {
                firstArg<Uuid>().let { id -> EpisodeRow(id, seasonId, 1) }
            }

            seriesService.addSeries(clubId, memberId, "tt0903747")

            verify { seasonRepository.create(globalSeriesId, 1) }
            verify { episodeRepository.create(seasonId, 1, "Pilot") }
        }

    @Test
    fun `addSeries merges in the IMDB rating fetched from OMDb`(): Unit =
        runBlocking {
            every { clubService.requireMembership(clubId, memberId) } returns membership()
            coEvery { tmdbClient.findTvByImdbId("tt0903747") } returns TmdbTvSummary(id = 1396)
            coEvery { tmdbClient.getTvDetails(1396) } returns
                TmdbTvDetails(
                    originalName = "Breaking Bad",
                    name = "Breaking Bad",
                    externalIds = TmdbExternalIds(imdbId = "tt0903747"),
                )
            coEvery { omdbClient.getImdbRating("tt0903747") } returns BigDecimal("9.5")

            val created = series()
            every {
                seriesRepository.create(
                    clubId = clubId,
                    chosenById = memberId,
                    imdbId = "tt0903747",
                    metadata = match { it.imdbRating == BigDecimal("9.5") },
                    mediaItemId = any(),
                )
            } returns created

            assertEquals(created, seriesService.addSeries(clubId, memberId, "tt0903747"))
        }

    @Test
    fun `updateDisplayTitle throws BadRequestException when CUSTOM has no title`() {
        val seriesId = Uuid.random()
        every { seriesRepository.findById(seriesId) } returns series(id = seriesId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()

        assertFailsWith<BadRequestException> {
            seriesService.updateDisplayTitle(seriesId, memberId, preference = CUSTOM)
        }
    }

    @Test
    fun `updateDisplayTitle throws BadRequestException when LANGUAGE has no languageCode`() {
        val seriesId = Uuid.random()
        every { seriesRepository.findById(seriesId) } returns series(id = seriesId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()

        assertFailsWith<BadRequestException> {
            seriesService.updateDisplayTitle(seriesId, memberId, preference = LANGUAGE)
        }
    }

    @Test
    fun `rate rejects an option from the wrong scale type`() {
        val seriesId = Uuid.random()
        val globalSeriesId = Uuid.random()
        val optionId = Uuid.random()
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns
            series(id = seriesId, globalSeriesId = globalSeriesId)
        every { seriesRepository.findById(seriesId) } returns series(id = seriesId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } throws
            BadRequestException("Rating option is not a QUALITY option")

        assertFailsWith<BadRequestException> { seriesService.rate(globalSeriesId, memberId, optionId) }
    }

    @Test
    fun `rate accepts independently optional quality and sentiment`() {
        val seriesId = Uuid.random()
        val globalSeriesId = Uuid.random()
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns
            series(id = seriesId, globalSeriesId = globalSeriesId)
        every { seriesRepository.findById(seriesId) } returns series(id = seriesId, globalSeriesId = globalSeriesId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        val review = SeriesReviewRow(globalSeriesId, memberId, comment = "great")
        every { seriesRepository.findReview(globalSeriesId, memberId) } returns null
        every { seriesRepository.upsertReview(globalSeriesId, memberId, comment = "great") } returns review

        assertEquals(review, seriesService.rate(globalSeriesId, memberId, comment = "great"))
    }

    @Test
    fun `rateQuality writes to a different target member's review when one is given`() {
        val seriesId = Uuid.random()
        val globalSeriesId = Uuid.random()
        val optionId = Uuid.random()
        val targetMemberId = Uuid.random()
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns
            series(id = seriesId, globalSeriesId = globalSeriesId)
        every { seriesRepository.findById(seriesId) } returns series(id = seriesId, globalSeriesId = globalSeriesId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.requireMembership(clubId, targetMemberId) } returns membership(memberId = targetMemberId)
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } returns Unit
        val review = SeriesReviewRow(globalSeriesId, targetMemberId, qualityOptionId = optionId)
        every { seriesRepository.findReview(globalSeriesId, targetMemberId) } returns null
        every { seriesRepository.updateReviewQuality(globalSeriesId, targetMemberId, optionId) } returns review

        assertEquals(review, seriesService.rateQuality(globalSeriesId, memberId, optionId, targetMemberId))
    }

    @Test
    fun `rateQuality logs the qualityOptionId change`() {
        val seriesId = Uuid.random()
        val globalSeriesId = Uuid.random()
        val optionId = Uuid.random()
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns
            series(id = seriesId, globalSeriesId = globalSeriesId)
        every { seriesRepository.findById(seriesId) } returns series(id = seriesId, globalSeriesId = globalSeriesId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.validateRatingOption(clubId, optionId, QUALITY) } returns Unit
        val review = SeriesReviewRow(globalSeriesId, memberId, qualityOptionId = optionId)
        every { seriesRepository.findReview(globalSeriesId, memberId) } returns null
        every { seriesRepository.updateReviewQuality(globalSeriesId, memberId, optionId) } returns review

        seriesService.rateQuality(globalSeriesId, memberId, optionId)

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = SERIES_REVIEW,
                entityId = globalSeriesId,
                field = "qualityOptionId",
                changedBy = memberId,
                subjectMemberId = memberId,
                oldValue = mapOf("optionId" to null),
                newValue = mapOf("optionId" to optionId.toString()),
            )
        }
    }

    @Test
    fun `rateQuality throws ForbiddenException when the target member isn't in the club`() {
        val seriesId = Uuid.random()
        val globalSeriesId = Uuid.random()
        val optionId = Uuid.random()
        val targetMemberId = Uuid.random()
        every { seriesRepository.findClubSeriesForMember(globalSeriesId, memberId) } returns
            series(id = seriesId, globalSeriesId = globalSeriesId)
        every { seriesRepository.findById(seriesId) } returns series(id = seriesId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { clubService.requireMembership(clubId, targetMemberId) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { seriesService.rateQuality(globalSeriesId, memberId, optionId, targetMemberId) }
    }

    @Test
    fun `findReview returns the acting member's existing review`() {
        val seriesId = Uuid.random()
        val globalSeriesId = Uuid.random()
        every { seriesRepository.findById(seriesId) } returns series(id = seriesId, globalSeriesId = globalSeriesId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        val review = SeriesReviewRow(globalSeriesId, memberId, comment = "great")
        every { seriesRepository.findReview(globalSeriesId, memberId) } returns review

        assertEquals(review, seriesService.findReview(globalSeriesId, clubId, memberId))
    }

    @Test
    fun `findReview returns an all-null placeholder when the acting member hasn't rated yet`() {
        val seriesId = Uuid.random()
        val globalSeriesId = Uuid.random()
        every { seriesRepository.findById(seriesId) } returns series(id = seriesId, globalSeriesId = globalSeriesId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { seriesRepository.findReview(globalSeriesId, memberId) } returns null

        assertEquals(SeriesReviewRow(globalSeriesId, memberId), seriesService.findReview(globalSeriesId, clubId, memberId))
    }

    @Test
    fun `importSeasonsAndEpisodes throws BadRequestException when the series has no tmdbId`(): Unit =
        runBlocking {
            val seriesId = Uuid.random()
            every { seriesRepository.findById(seriesId) } returns series(id = seriesId).copy(tmdbId = null)
            every { clubService.requireMembership(clubId, memberId) } returns membership()

            assertFailsWith<BadRequestException> { seriesService.importSeasonsAndEpisodes(seriesId, memberId) }
        }

    @Test
    fun `importSeasonsAndEpisodes creates every season and episode TMDB has, none previously known`(): Unit =
        runBlocking {
            val seriesId = Uuid.random()
            val globalSeriesId = Uuid.random()
            val season1Id = Uuid.random()
            val season2Id = Uuid.random()
            every {
                seriesRepository.findById(seriesId)
            } returns series(id = seriesId, globalSeriesId = globalSeriesId)
            every { clubService.requireMembership(clubId, memberId) } returns membership()

            coEvery { tmdbClient.getTvDetails(1396) } returns TmdbTvDetails(
                originalName = "Breaking Bad",
                name = "Breaking Bad",
                seasons = listOf(TmdbSeasonSummary(1), TmdbSeasonSummary(2)),
            )
            coEvery { omdbClient.getSeasonEpisodes(any(), any()) } returns null
            every { seasonRepository.listBySeries(globalSeriesId) } returns emptyList()
            every { seasonRepository.create(globalSeriesId, 1) } returns SeasonRow(season1Id, globalSeriesId, 1)
            every { seasonRepository.create(globalSeriesId, 2) } returns SeasonRow(season2Id, globalSeriesId, 2)

            coEvery { tmdbClient.getSeasonDetails(1396, 1) } returns TmdbSeasonDetails(
                seasonNumber = 1,
                episodes = listOf(TmdbEpisodeDetails(name = "Pilot", episodeNumber = 1)),
            )
            coEvery { tmdbClient.getSeasonDetails(1396, 2) } returns TmdbSeasonDetails(
                seasonNumber = 2,
                episodes = listOf(TmdbEpisodeDetails(name = "Seven Thirty-Seven", episodeNumber = 1)),
            )
            every { episodeRepository.listBySeason(season1Id) } returns emptyList()
            every { episodeRepository.listBySeason(season2Id) } returns emptyList()
            every {
                episodeRepository.create(season1Id, 1, "Pilot")
            } returns EpisodeRow(Uuid.random(), season1Id, 1, title = "Pilot")
            every {
                episodeRepository.create(season2Id, 1, "Seven Thirty-Seven")
            } returns EpisodeRow(Uuid.random(), season2Id, 1, title = "Seven Thirty-Seven")
            every { episodeRepository.updateTmdbMetadata(any(), any()) } answers {
                firstArg<Uuid>().let { id ->
                    EpisodeRow(id, season1Id, 1)
                }
            }

            val created = seriesService.importSeasonsAndEpisodes(seriesId, memberId)

            assertEquals(4, created) // 2 seasons + 2 episodes
            verify { episodeRepository.create(season1Id, 1, "Pilot") }
            verify { episodeRepository.create(season2Id, 1, "Seven Thirty-Seven") }
        }

    @Test
    fun `importCatalogEpisodes needs no club, and simultaneous imports of a series create its rows once`(): Unit =
        runBlocking {
            val mediaItemId = Uuid.random()
            val globalSeriesId = Uuid.random()
            val season = SeasonRow(Uuid.random(), globalSeriesId, 1)
            val episode = EpisodeRow(Uuid.random(), season.id, 1, title = "Pilot")
            every { seriesRepository.findCatalogByMediaItemId(mediaItemId) } returns SeriesCatalogRow(
                globalSeriesId = globalSeriesId,
                imdbId = "tt0903747",
                tmdbId = "1396",
                originalTitle = "Breaking Bad",
                translations = emptyList(),
            )
            coEvery { tmdbClient.getTvDetails(1396) } returns
                TmdbTvDetails(originalName = "Breaking Bad", name = "Breaking Bad", seasons = listOf(TmdbSeasonSummary(1)))
            coEvery { omdbClient.getSeasonEpisodes(any(), any()) } returns null
            coEvery { tmdbClient.getSeasonDetails(1396, 1) } coAnswers {
                yield()
                TmdbSeasonDetails(seasonNumber = 1, episodes = listOf(TmdbEpisodeDetails(name = "Pilot", episodeNumber = 1)))
            }
            val seasons = mutableListOf<SeasonRow>()
            val episodes = mutableListOf<EpisodeRow>()
            every { seasonRepository.listBySeries(globalSeriesId) } answers { seasons.toList() }
            every { seasonRepository.create(globalSeriesId, 1) } answers { season.also { seasons += it } }
            every { episodeRepository.listBySeason(season.id) } answers { episodes.toList() }
            every { episodeRepository.create(season.id, 1, "Pilot") } answers { episode.also { episodes += it } }
            every { episodeRepository.updateTmdbMetadata(episode.id, any()) } returns episode

            val created = List(2) { async { seriesService.importCatalogEpisodes(mediaItemId) } }.awaitAll()

            assertEquals(listOf(2, 0), created)
            verify(exactly = 0) { clubService.requireMembership(any(), any()) }
        }

    @Test
    fun `loadEpisodes imports a series only when it has no episodes yet, unless asked to refresh`(): Unit =
        runBlocking {
            val globalSeriesId = Uuid.random()
            val season = SeasonRow(Uuid.random(), globalSeriesId, 1)
            val episode = EpisodeRow(Uuid.random(), season.id, 1, title = "Pilot")
            val episodes = mutableListOf<EpisodeRow>()
            every { seriesRepository.findCatalogByTmdbId("1396") } returns SeriesCatalogRow(
                globalSeriesId = globalSeriesId,
                imdbId = "tt0903747",
                tmdbId = "1396",
                originalTitle = "Breaking Bad",
                translations = emptyList(),
            )
            coEvery { tmdbClient.getTvDetails(1396) } returns
                TmdbTvDetails(originalName = "Breaking Bad", name = "Breaking Bad", seasons = listOf(TmdbSeasonSummary(1)))
            coEvery { omdbClient.getSeasonEpisodes(any(), any()) } returns null
            coEvery { tmdbClient.getSeasonDetails(1396, 1) } returns
                TmdbSeasonDetails(seasonNumber = 1, episodes = listOf(TmdbEpisodeDetails(name = "Pilot", episodeNumber = 1)))
            every { seasonRepository.listBySeries(globalSeriesId) } returns listOf(season)
            every { episodeRepository.listBySeason(season.id) } answers { episodes.toList() }
            every { episodeRepository.create(season.id, 1, "Pilot") } answers { episode.also { episodes += it } }
            every { episodeRepository.updateTmdbMetadata(episode.id, any()) } returns episode

            assertEquals(listOf(episode), seriesService.loadEpisodes(1396).episodesBySeason[season.id])
            seriesService.loadEpisodes(1396)
            coVerify(exactly = 1) { tmdbClient.getTvDetails(1396) }

            seriesService.loadEpisodes(1396, refresh = true)
            coVerify(exactly = 2) { tmdbClient.getTvDetails(1396) }
        }

    @Test
    fun `importSeasonsAndEpisodes creates the episode under OMDb's canonical number when it disagrees with TMDB's`(): Unit =
        runBlocking {
            // Cowboy Bebop case: TMDB numbers this episode 14 (broadcast order), OMDb/IMDB calls it 4.
            val seriesId = Uuid.random()
            val globalSeriesId = Uuid.random()
            val seasonId = Uuid.random()
            every {
                seriesRepository.findById(seriesId)
            } returns series(id = seriesId, globalSeriesId = globalSeriesId)
            every { clubService.requireMembership(clubId, memberId) } returns membership()

            coEvery { tmdbClient.getTvDetails(1396) } returns TmdbTvDetails(
                originalName = "Cowboy Bebop",
                name = "Cowboy Bebop",
                seasons = listOf(TmdbSeasonSummary(1)),
            )
            every { seasonRepository.listBySeries(globalSeriesId) } returns emptyList()
            every { seasonRepository.create(globalSeriesId, 1) } returns SeasonRow(seasonId, globalSeriesId, 1)

            coEvery { tmdbClient.getSeasonDetails(1396, 1) } returns TmdbSeasonDetails(
                seasonNumber = 1,
                episodes = listOf(TmdbEpisodeDetails(name = "Gateway Shuffle", episodeNumber = 14)),
            )
            coEvery { omdbClient.getSeasonEpisodes("tt0903747", 1) } returns listOf(
                OmdbSeasonEpisode(title = "Gateway Shuffle", episode = "4", imdbId = "tt0618968", imdbRating = "7.7"),
            )
            every { episodeRepository.listBySeason(seasonId) } returns emptyList()
            every {
                episodeRepository.create(seasonId, 4, "Gateway Shuffle")
            } returns EpisodeRow(Uuid.random(), seasonId, 4, title = "Gateway Shuffle")
            every {
                episodeRepository.updateTmdbMetadata(any(), match { it.imdbId == "tt0618968" && it.imdbRating == BigDecimal("7.7") })
            } answers { EpisodeRow(firstArg(), seasonId, 4, title = "Gateway Shuffle") }

            seriesService.importSeasonsAndEpisodes(seriesId, memberId)

            verify { episodeRepository.create(seasonId, 4, "Gateway Shuffle") }
            verify(exactly = 0) { episodeRepository.create(seasonId, 14, any()) }
        }

    @Test
    fun `importSeasonsAndEpisodes falls back to TMDB's own number for one episode OMDb has no confident match for`(): Unit =
        runBlocking {
            // OMDb only has usable data for one of the season's two episodes -- the other keeps TMDB's own number.
            val seriesId = Uuid.random()
            val globalSeriesId = Uuid.random()
            val seasonId = Uuid.random()
            every {
                seriesRepository.findById(seriesId)
            } returns series(id = seriesId, globalSeriesId = globalSeriesId)
            every { clubService.requireMembership(clubId, memberId) } returns membership()

            coEvery { tmdbClient.getTvDetails(1396) } returns TmdbTvDetails(
                originalName = "Cowboy Bebop",
                name = "Cowboy Bebop",
                seasons = listOf(TmdbSeasonSummary(1)),
            )
            every { seasonRepository.listBySeries(globalSeriesId) } returns emptyList()
            every { seasonRepository.create(globalSeriesId, 1) } returns SeasonRow(seasonId, globalSeriesId, 1)

            coEvery { tmdbClient.getSeasonDetails(1396, 1) } returns TmdbSeasonDetails(
                seasonNumber = 1,
                episodes = listOf(
                    TmdbEpisodeDetails(name = "Gateway Shuffle", episodeNumber = 14),
                    TmdbEpisodeDetails(name = "A Completely Unmatched Recap Special", episodeNumber = 27),
                ),
            )
            coEvery { omdbClient.getSeasonEpisodes("tt0903747", 1) } returns listOf(
                OmdbSeasonEpisode(title = "Gateway Shuffle", episode = "4", imdbId = "tt0618968"),
            )
            every { episodeRepository.listBySeason(seasonId) } returns emptyList()
            every {
                episodeRepository.create(seasonId, 4, "Gateway Shuffle")
            } returns EpisodeRow(Uuid.random(), seasonId, 4, title = "Gateway Shuffle")
            every {
                episodeRepository.create(seasonId, 27, "A Completely Unmatched Recap Special")
            } returns EpisodeRow(Uuid.random(), seasonId, 27, title = "A Completely Unmatched Recap Special")
            every { episodeRepository.updateTmdbMetadata(any(), any()) } answers {
                EpisodeRow(firstArg(), seasonId, 1)
            }

            seriesService.importSeasonsAndEpisodes(seriesId, memberId)

            verify { episodeRepository.create(seasonId, 4, "Gateway Shuffle") }
            verify { episodeRepository.create(seasonId, 27, "A Completely Unmatched Recap Special") }
        }

    @Test
    fun `importSeasonsAndEpisodes falls back to TMDB's own numbering entirely when OMDb has nothing for this season`(): Unit =
        runBlocking {
            val seriesId = Uuid.random()
            val globalSeriesId = Uuid.random()
            val seasonId = Uuid.random()
            every {
                seriesRepository.findById(seriesId)
            } returns series(id = seriesId, globalSeriesId = globalSeriesId)
            every { clubService.requireMembership(clubId, memberId) } returns membership()

            coEvery { tmdbClient.getTvDetails(1396) } returns TmdbTvDetails(
                originalName = "Breaking Bad",
                name = "Breaking Bad",
                seasons = listOf(TmdbSeasonSummary(1)),
            )
            every { seasonRepository.listBySeries(globalSeriesId) } returns emptyList()
            every { seasonRepository.create(globalSeriesId, 1) } returns SeasonRow(seasonId, globalSeriesId, 1)

            coEvery { tmdbClient.getSeasonDetails(1396, 1) } returns TmdbSeasonDetails(
                seasonNumber = 1,
                episodes = listOf(TmdbEpisodeDetails(name = "Pilot", episodeNumber = 1)),
            )
            coEvery { omdbClient.getSeasonEpisodes("tt0903747", 1) } returns null
            every { episodeRepository.listBySeason(seasonId) } returns emptyList()
            every {
                episodeRepository.create(seasonId, 1, "Pilot")
            } returns EpisodeRow(Uuid.random(), seasonId, 1, title = "Pilot")
            every { episodeRepository.updateTmdbMetadata(any(), any()) } answers {
                EpisodeRow(firstArg(), seasonId, 1)
            }

            seriesService.importSeasonsAndEpisodes(seriesId, memberId)

            verify { episodeRepository.create(seasonId, 1, "Pilot") }
        }

    @Test
    fun `importSeasonsAndEpisodes falls back to TMDB's own number when the OMDb-corrected one collides with an unrelated episode`(): Unit =
        runBlocking {
            // ep5 "Bonus Recap" already sits at TMDB number 5; unrelated ep14 "Real Episode" gets OMDb-corrected
            // to that same number by coincidence. (season, number) is a real DB constraint, so "Real Episode"
            // must fall back to its own TMDB number (14) rather than being dropped because 5 is taken.
            val seriesId = Uuid.random()
            val globalSeriesId = Uuid.random()
            val seasonId = Uuid.random()
            every {
                seriesRepository.findById(seriesId)
            } returns series(id = seriesId, globalSeriesId = globalSeriesId)
            every { clubService.requireMembership(clubId, memberId) } returns membership()

            coEvery { tmdbClient.getTvDetails(1396) } returns TmdbTvDetails(
                originalName = "Cowboy Bebop",
                name = "Cowboy Bebop",
                seasons = listOf(TmdbSeasonSummary(1)),
            )
            every { seasonRepository.listBySeries(globalSeriesId) } returns listOf(SeasonRow(seasonId, globalSeriesId, 1))

            coEvery { tmdbClient.getSeasonDetails(1396, 1) } returns TmdbSeasonDetails(
                seasonNumber = 1,
                episodes = listOf(
                    TmdbEpisodeDetails(name = "Bonus Recap", episodeNumber = 5),
                    TmdbEpisodeDetails(name = "Real Episode", episodeNumber = 14),
                ),
            )
            coEvery { omdbClient.getSeasonEpisodes("tt0903747", 1) } returns listOf(
                OmdbSeasonEpisode(title = "Real Episode", episode = "5", imdbId = "tt0000001"),
            )
            every {
                episodeRepository.listBySeason(seasonId)
            } returns listOf(EpisodeRow(Uuid.random(), seasonId, 5, title = "Bonus Recap"))
            every {
                episodeRepository.create(seasonId, 14, "Real Episode")
            } returns EpisodeRow(Uuid.random(), seasonId, 14, title = "Real Episode")
            every { episodeRepository.updateTmdbMetadata(any(), any()) } answers { EpisodeRow(firstArg(), seasonId, 14) }

            seriesService.importSeasonsAndEpisodes(seriesId, memberId)

            verify { episodeRepository.create(seasonId, 14, "Real Episode") }
            verify(exactly = 0) { episodeRepository.create(seasonId, 5, any()) }
        }

    @Test
    fun `importSeasonsAndEpisodes does not create a duplicate for a legacy episode already sitting under TMDB's old wrong number`(): Unit =
        runBlocking {
            // A prior import already created this episode under TMDB's wrong number (14); re-running after OMDb
            // corrects it to 4 must not create a duplicate -- the stale row stays (fill only, never renumber).
            val seriesId = Uuid.random()
            val globalSeriesId = Uuid.random()
            val seasonId = Uuid.random()
            every {
                seriesRepository.findById(seriesId)
            } returns series(id = seriesId, globalSeriesId = globalSeriesId)
            every { clubService.requireMembership(clubId, memberId) } returns membership()

            coEvery { tmdbClient.getTvDetails(1396) } returns TmdbTvDetails(
                originalName = "Cowboy Bebop",
                name = "Cowboy Bebop",
                seasons = listOf(TmdbSeasonSummary(1)),
            )
            every { seasonRepository.listBySeries(globalSeriesId) } returns listOf(SeasonRow(seasonId, globalSeriesId, 1))

            coEvery { tmdbClient.getSeasonDetails(1396, 1) } returns TmdbSeasonDetails(
                seasonNumber = 1,
                episodes = listOf(TmdbEpisodeDetails(name = "Gateway Shuffle", episodeNumber = 14)),
            )
            coEvery { omdbClient.getSeasonEpisodes("tt0903747", 1) } returns listOf(
                OmdbSeasonEpisode(title = "Gateway Shuffle", episode = "4", imdbId = "tt0618968"),
            )
            every {
                episodeRepository.listBySeason(seasonId)
            } returns listOf(EpisodeRow(Uuid.random(), seasonId, 14, title = "Gateway Shuffle"))

            val created = seriesService.importSeasonsAndEpisodes(seriesId, memberId)

            assertEquals(0, created)
            verify(exactly = 0) { episodeRepository.create(any(), any(), any()) }
        }

    @Test
    fun `importSeasonsAndEpisodes creates both halves of a two-parter, not just the first`(): Unit =
        runBlocking {
            // "Jupiter Jazz (1)"/"(2)" score exactly TITLE_MATCH_THRESHOLD on episodeTitleSimilarity -- the old
            // code re-queried listBySeason() per loop iteration, so "(2)" saw "(1)" (created moments earlier in
            // the same run) and treated it as already existing, silently dropping it.
            val seriesId = Uuid.random()
            val globalSeriesId = Uuid.random()
            val seasonId = Uuid.random()
            every {
                seriesRepository.findById(seriesId)
            } returns series(id = seriesId, globalSeriesId = globalSeriesId)
            every { clubService.requireMembership(clubId, memberId) } returns membership()

            coEvery { tmdbClient.getTvDetails(1396) } returns TmdbTvDetails(
                originalName = "Cowboy Bebop",
                name = "Cowboy Bebop",
                seasons = listOf(TmdbSeasonSummary(1)),
            )
            every { seasonRepository.listBySeries(globalSeriesId) } returns emptyList()
            every { seasonRepository.create(globalSeriesId, 1) } returns SeasonRow(seasonId, globalSeriesId, 1)

            coEvery { tmdbClient.getSeasonDetails(1396, 1) } returns TmdbSeasonDetails(
                seasonNumber = 1,
                episodes = listOf(
                    TmdbEpisodeDetails(name = "Jupiter Jazz (1)", episodeNumber = 8),
                    TmdbEpisodeDetails(name = "Jupiter Jazz (2)", episodeNumber = 9),
                ),
            )
            coEvery { omdbClient.getSeasonEpisodes("tt0903747", 1) } returns listOf(
                OmdbSeasonEpisode(title = "Jupiter Jazz: Part 1", episode = "12", imdbId = "tt0618973"),
                OmdbSeasonEpisode(title = "Jupiter Jazz: Part 2", episode = "13", imdbId = "tt0824569"),
            )
            every { episodeRepository.listBySeason(seasonId) } returns emptyList()
            every {
                episodeRepository.create(seasonId, 12, "Jupiter Jazz (1)")
            } returns EpisodeRow(Uuid.random(), seasonId, 12, title = "Jupiter Jazz (1)")
            every {
                episodeRepository.create(seasonId, 13, "Jupiter Jazz (2)")
            } returns EpisodeRow(Uuid.random(), seasonId, 13, title = "Jupiter Jazz (2)")
            every { episodeRepository.updateTmdbMetadata(any(), any()) } answers { EpisodeRow(firstArg(), seasonId, 1) }

            val created = seriesService.importSeasonsAndEpisodes(seriesId, memberId)

            assertEquals(3, created) // season + both episodes
            verify { episodeRepository.create(seasonId, 12, "Jupiter Jazz (1)") }
            verify { episodeRepository.create(seasonId, 13, "Jupiter Jazz (2)") }
        }

    @Test
    fun `importSeasonsAndEpisodes is idempotent -- existing seasons and episodes aren't recreated`(): Unit =
        runBlocking {
            val seriesId = Uuid.random()
            val globalSeriesId = Uuid.random()
            val seasonId = Uuid.random()
            every {
                seriesRepository.findById(seriesId)
            } returns series(id = seriesId, globalSeriesId = globalSeriesId)
            every { clubService.requireMembership(clubId, memberId) } returns membership()

            coEvery { tmdbClient.getTvDetails(1396) } returns TmdbTvDetails(
                originalName = "Breaking Bad",
                name = "Breaking Bad",
                seasons = listOf(TmdbSeasonSummary(1)),
            )
            coEvery { omdbClient.getSeasonEpisodes(any(), any()) } returns null
            every {
                seasonRepository.listBySeries(globalSeriesId)
            } returns listOf(SeasonRow(seasonId, globalSeriesId, 1))

            coEvery { tmdbClient.getSeasonDetails(1396, 1) } returns TmdbSeasonDetails(
                seasonNumber = 1,
                episodes = listOf(TmdbEpisodeDetails(name = "Pilot", episodeNumber = 1)),
            )
            every {
                episodeRepository.listBySeason(seasonId)
            } returns listOf(EpisodeRow(Uuid.random(), seasonId, 1, title = "Pilot"))

            val created = seriesService.importSeasonsAndEpisodes(seriesId, memberId)

            assertEquals(0, created)
            verify(exactly = 0) { seasonRepository.create(any(), any()) }
            verify(exactly = 0) { episodeRepository.create(any(), any(), any()) }
        }

    @Test
    fun `importSeasonsAndEpisodes recovers on retry after a transient failure partway through`(): Unit =
        runBlocking {
            // A transient TMDB failure partway through a best-effort import leaves later seasons missing; the
            // manual re-import endpoint must pick up exactly what didn't finish, without duplicating what did.
            val seriesId = Uuid.random()
            val globalSeriesId = Uuid.random()
            val season1Id = Uuid.random()
            val season2Id = Uuid.random()
            every {
                seriesRepository.findById(seriesId)
            } returns series(id = seriesId, globalSeriesId = globalSeriesId)
            every { clubService.requireMembership(clubId, memberId) } returns membership()

            coEvery { tmdbClient.getTvDetails(1396) } returns TmdbTvDetails(
                originalName = "Twin Peaks",
                name = "Twin Peaks",
                seasons = listOf(TmdbSeasonSummary(1), TmdbSeasonSummary(2)),
            )
            coEvery { omdbClient.getSeasonEpisodes(any(), any()) } returns null
            every { seasonRepository.create(globalSeriesId, 1) } returns SeasonRow(season1Id, globalSeriesId, 1)
            coEvery { tmdbClient.getSeasonDetails(1396, 1) } returns TmdbSeasonDetails(
                seasonNumber = 1,
                episodes = listOf(TmdbEpisodeDetails(name = "Pilot", episodeNumber = 1)),
            )
            every { episodeRepository.listBySeason(season1Id) } returns emptyList()
            every {
                episodeRepository.create(season1Id, 1, "Pilot")
            } returns EpisodeRow(Uuid.random(), season1Id, 1, title = "Pilot")
            every { episodeRepository.updateTmdbMetadata(any(), any()) } answers {
                firstArg<Uuid>().let { id -> EpisodeRow(id, season1Id, 1) }
            }

            // First call: season 1 imports fine, season 2 hits a transient failure.
            every { seasonRepository.listBySeries(globalSeriesId) } returns emptyList()
            coEvery { tmdbClient.getSeasonDetails(1396, 2) } throws RuntimeException("TMDB rate limited")

            assertFailsWith<RuntimeException> { seriesService.importSeasonsAndEpisodes(seriesId, memberId) }
            verify { seasonRepository.create(globalSeriesId, 1) }
            verify { episodeRepository.create(season1Id, 1, "Pilot") }

            // Retry via the manual re-import endpoint: season 1 is already there (idempotent, not recreated),
            // season 2 (the revival, in the real-world case) now succeeds and gets created.
            every {
                seasonRepository.listBySeries(globalSeriesId)
            } returns listOf(SeasonRow(season1Id, globalSeriesId, 1))
            every {
                episodeRepository.listBySeason(season1Id)
            } returns listOf(EpisodeRow(Uuid.random(), season1Id, 1, title = "Pilot"))
            every { seasonRepository.create(globalSeriesId, 2) } returns SeasonRow(season2Id, globalSeriesId, 2)
            coEvery { tmdbClient.getSeasonDetails(1396, 2) } returns TmdbSeasonDetails(
                seasonNumber = 2,
                episodes = listOf(TmdbEpisodeDetails(name = "The Return", episodeNumber = 1)),
            )
            every { episodeRepository.listBySeason(season2Id) } returns emptyList()
            every {
                episodeRepository.create(season2Id, 1, "The Return")
            } returns EpisodeRow(Uuid.random(), season2Id, 1, title = "The Return")

            val created = seriesService.importSeasonsAndEpisodes(seriesId, memberId)

            assertEquals(2, created) // season 2 + its 1 episode
            verify(exactly = 1) { seasonRepository.create(globalSeriesId, 1) }
            verify { seasonRepository.create(globalSeriesId, 2) }
            verify { episodeRepository.create(season2Id, 1, "The Return") }
        }

    @Test
    fun `episodeTitleSimilarity is 1 for an exact match, near 0 for unrelated titles`() {
        assertEquals(1.0, episodeTitleSimilarity("Gateway Shuffle", "Gateway Shuffle"))
        assertEquals(0.0, episodeTitleSimilarity("Waltz for Venus", "Gateway Shuffle"))
    }

    @Test
    fun `episodeTitleSimilarity tolerates the punctuation-only drift seen between TMDB and OMDb titles`() {
        // TMDB: "Jupiter Jazz (1)" / OMDb: "Jupiter Jazz: Part 1" -- same episode, different formatting.
        val similarity = episodeTitleSimilarity("Jupiter Jazz (1)", "Jupiter Jazz: Part 1")

        assert(similarity > 0.5) { "expected > 0.5, was $similarity" }
    }

    @Test
    fun `episodeTitleSimilarity does not confuse a two-parter's other half`() {
        val correctPart = episodeTitleSimilarity("Jupiter Jazz (1)", "Jupiter Jazz: Part 1")
        val wrongPart = episodeTitleSimilarity("Jupiter Jazz (1)", "Jupiter Jazz: Part 2")

        assert(wrongPart < correctPart) { "expected Part 2 ($wrongPart) to score below Part 1 ($correctPart)" }
    }

    @Test
    fun `matchOmdbEpisodes pairs TMDB's mis-numbered episodes to OMDb's canonical numbering by title`() {
        // TMDB numbers Cowboy Bebop by broadcast order, not OMDb/IMDB's session order: TMDB's "Waltz for Venus"
        // (ep4) is OMDb's ep8, and TMDB's "Gateway Shuffle" (ep14) is OMDb's ep4.
        val tmdbEpisodes = listOf(
            TmdbEpisodeDetails(name = "Waltz for Venus", episodeNumber = 4),
            TmdbEpisodeDetails(name = "Gateway Shuffle", episodeNumber = 14),
        )
        val omdbEpisodes = listOf(
            OmdbSeasonEpisode(title = "Gateway Shuffle", episode = "4", imdbId = "tt0618968"),
            OmdbSeasonEpisode(title = "Waltz for Venus", episode = "8", imdbId = "tt0618981"),
        )

        val matches = matchOmdbEpisodes(tmdbEpisodes, omdbEpisodes)

        assertEquals(8, matches[4]?.number)
        assertEquals(4, matches[14]?.number)
    }

    @Test
    fun `matchOmdbEpisodes omits a TMDB episode with no confident OMDb match`() {
        val tmdbEpisodes = listOf(TmdbEpisodeDetails(name = "A Bonus Recap Special", episodeNumber = 27))
        val omdbEpisodes = listOf(OmdbSeasonEpisode(title = "Gateway Shuffle", episode = "4", imdbId = "tt0618968"))

        assertEquals(emptyMap(), matchOmdbEpisodes(tmdbEpisodes, omdbEpisodes))
    }

    @Test
    fun `matchOmdbEpisodes never reuses the same OMDb episode for two different TMDB episodes`() {
        // Both TMDB titles are near-identical ("Jupiter Jazz" two-parter) -- without a uniqueness guarantee,
        // a naive best-match-per-TMDB-entry pass could greedily give both the same OMDb episode.
        val tmdbEpisodes = listOf(
            TmdbEpisodeDetails(name = "Jupiter Jazz (1)", episodeNumber = 8),
            TmdbEpisodeDetails(name = "Jupiter Jazz (2)", episodeNumber = 9),
        )
        val omdbEpisodes = listOf(
            OmdbSeasonEpisode(title = "Jupiter Jazz: Part 1", episode = "12", imdbId = "tt0618973"),
            OmdbSeasonEpisode(title = "Jupiter Jazz: Part 2", episode = "13", imdbId = "tt0824569"),
        )

        val matches = matchOmdbEpisodes(tmdbEpisodes, omdbEpisodes)

        assertEquals(12, matches[8]?.number)
        assertEquals(13, matches[9]?.number)
    }

    @Test
    fun `listReviews propagates the read-scope denial`() {
        every { clubService.readScope(clubId, memberId) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { seriesService.listReviews(Uuid.random(), clubId, memberId) }
    }

    private fun membership(memberId: Uuid = this.memberId) = ClubMembershipRow(clubId, memberId, MEMBER, 0, Clock.System.now())

    private fun series(id: Uuid = Uuid.random(), globalSeriesId: Uuid = Uuid.random()) = SeriesRow(
        id = id,
        globalSeriesId = globalSeriesId,
        clubId = clubId,
        chosenById = memberId,
        imdbId = "tt0903747",
        tmdbId = "1396",
        originalTitle = "Breaking Bad",
        translations = listOf(Translation("en", "US", "English", "Breaking Bad")),
        displayTitlePreference = ORIGINAL,
        year = 2008,
        genre = listOf("Drama", "Crime"),
        originCountry = listOf("US"),
        productionCountries = listOf("United States of America"),
        creator = "Vince Gilligan",
        createdAt = Clock.System.now(),
    )

    private fun mediaItem() = MediaItemRow(
        id = Uuid.random(),
        type = SERIES,
        imdbId = "tt0903747",
        title = "Breaking Bad",
        createdAt = Clock.System.now(),
    )

    @Test
    fun `searchSeries attaches each result's creator, and leaves it null when TMDB details fail`(): Unit = runBlocking {
        coEvery { tmdbClient.searchTv("dark") } returns listOf(searchItem(70523, "Dark"), searchItem(2, "Other"))
        coEvery { tmdbClient.getTvDetails(70523) } returns TmdbTvDetails(
            originalName = "Dark",
            name = "Dark",
            createdBy = listOf(TmdbCreator(name = "Baran bo Odar")),
        )
        coEvery { tmdbClient.getTvDetails(2) } throws RuntimeException("TMDB down")

        val results = seriesService.searchSeries("dark")

        assertEquals(listOf("Baran bo Odar", null), results.map { it.creator })
    }

    private fun searchItem(id: Int, name: String) = TmdbTvSearchItem(id = id, name = name, originalName = name)

    @Test
    fun `searchSeries resolves an imdb link to its exact series and skips the title search`(): Unit = runBlocking {
        coEvery { tmdbClient.findTvByImdbId("tt0903747") } returns TmdbTvSummary(id = 1396)
        coEvery { tmdbClient.findTvById(1396) } returns searchItem(1396, "Breaking Bad")

        val results = seriesService.searchSeries("https://www.imdb.com/title/tt0903747/")

        assertEquals(listOf(1396), results.map { it.id })
        coVerify(exactly = 0) { tmdbClient.searchTv(any()) }
    }

    @Test
    fun `searchSeries returns nothing for an imdb id TMDB does not know, without a title search`(): Unit = runBlocking {
        coEvery { tmdbClient.findTvByImdbId("tt0000001") } returns null

        assertEquals(emptyList(), seriesService.searchSeries("tt0000001"))
        coVerify(exactly = 0) { tmdbClient.searchTv(any()) }
    }

    @Test
    fun `searchSeries puts an exact tmdb id match first and does not repeat it among the title results`(): Unit = runBlocking {
        coEvery { tmdbClient.findTvById(1917) } returns searchItem(1917, "Fire Beadman")
        coEvery { tmdbClient.searchTv("1917") } returns listOf(
            searchItem(237108, "Davos 1917"),
            searchItem(1917, "Fire Beadman"),
        )

        assertEquals(listOf(1917, 237108), seriesService.searchSeries("1917").map { it.id })
    }

    @Test
    fun `searchSeries returns nothing for a blank query without calling TMDB`(): Unit = runBlocking {
        assertEquals(emptyList(), seriesService.searchSeries("   "))
        coVerify(exactly = 0) { tmdbClient.searchTv(any()) }
        coVerify(exactly = 0) { tmdbClient.findTvById(any()) }
    }
}
