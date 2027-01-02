package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.ClubRole.MEMBER
import br.com.gabryel.movieclub.db.EntityType.WATCHLIST_ENTRY
import br.com.gabryel.movieclub.db.MediaItemType
import br.com.gabryel.movieclub.db.MediaItemType.MOVIE
import br.com.gabryel.movieclub.db.MediaItemType.SERIES
import br.com.gabryel.movieclub.db.repositories.MovieRepository
import br.com.gabryel.movieclub.db.repositories.SeriesRepository
import br.com.gabryel.movieclub.db.repositories.WatchlistRepository
import br.com.gabryel.movieclub.db.repositories.dto.CatalogTitleInfo
import br.com.gabryel.movieclub.db.repositories.dto.ClubMembershipRow
import br.com.gabryel.movieclub.db.repositories.dto.MediaItemRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.Translation
import br.com.gabryel.movieclub.db.repositories.dto.WatchlistEntryRow
import br.com.gabryel.movieclub.exception.BadRequestException
import br.com.gabryel.movieclub.exception.ForbiddenException
import br.com.gabryel.movieclub.exception.NotFoundException
import br.com.gabryel.movieclub.service.tmdb.TmdbClient
import io.mockk.Runs
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.uuid.Uuid

class WatchlistServiceTest {
    private val watchlistRepository = mockk<WatchlistRepository>()
    private val clubService = mockk<ClubService>()
    private val movieRepository = mockk<MovieRepository>()
    private val seriesRepository = mockk<SeriesRepository>()
    private val tmdbClient = mockk<TmdbClient>()
    private val movieService = mockk<MovieService>()
    private val seriesService = mockk<SeriesService>()
    private val episodeService = mockk<EpisodeService>()
    private val auditLogService = mockk<AuditLogService>(relaxed = true)
    private val watchlistService = WatchlistService(
        watchlistRepository,
        clubService,
        movieRepository,
        seriesRepository,
        tmdbClient,
        movieService,
        seriesService,
        episodeService,
        auditLogService,
        CoroutineScope(Dispatchers.Unconfined),
    )

    private val clubId = Uuid.random()
    private val memberId = Uuid.random()

    init {
        every { watchlistRepository.findByClubMemberAndMediaItem(any(), any(), any()) } returns null
        every { movieRepository.findCatalogTitleInfoByMediaItemIds(any()) } returns emptyMap()
        every { seriesRepository.findCatalogTitleInfoByMediaItemIds(any()) } returns emptyMap()
        coEvery { seriesService.importCatalogEpisodes(any()) } returns 0
    }

    @Test
    fun `addEntry throws BadRequestException for a non-numeric tmdbId`(): Unit = runBlocking {
        every { clubService.requireMembership(clubId, memberId) } returns membership()

        assertFailsWith<BadRequestException> { watchlistService.addEntry(clubId, memberId, MOVIE, "not-a-number") }
    }

    @Test
    fun `addEntry resolves the movie through MovieService and creates an entry referencing its MediaItem`(): Unit =
        runBlocking {
            every { clubService.requireMembership(clubId, memberId) } returns membership()
            val item = mediaItem()
            coEvery { movieService.findOrCreateCatalogMediaItem(438631) } returns item

            val expected = entry(mediaItemId = item.id)
            every { watchlistRepository.create(clubId, memberId, item.id) } returns expected

            assertEquals(expected, watchlistService.addEntry(clubId, memberId, MOVIE, "438631"))
        }

    @Test
    fun `addEntry logs the entry's creation`(): Unit = runBlocking {
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        val item = mediaItem()
        coEvery { movieService.findOrCreateCatalogMediaItem(438631) } returns item

        val expected = entry(mediaItemId = item.id)
        every { watchlistRepository.create(clubId, memberId, item.id) } returns expected

        watchlistService.addEntry(clubId, memberId, MOVIE, "438631")

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = WATCHLIST_ENTRY,
                entityId = expected.id,
                field = "created",
                changedBy = memberId,
                subjectMemberId = memberId,
                newValue = mapOf("mediaItemId" to item.id.toString(), "type" to "MOVIE"),
            )
        }
    }

    /** Regression guard: a bare `mediaItemRepository.findOrCreate` never creates the Series catalog row, so a
     * series added straight to the Watchlist had no `originalLanguage`/`translations` for `resolveTitle` to use,
     * silently ignoring the club's language preferences. Delegating to `SeriesService.findOrCreateCatalogMediaItem`
     * ensures that catalog row always exists. */
    @Test
    fun `addEntry resolves a series through SeriesService, not a bare MediaItem lookup`(): Unit = runBlocking {
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        val item = mediaItem().copy(type = SERIES)
        coEvery { seriesService.findOrCreateCatalogMediaItem(1396) } returns item

        val expected = entry(mediaItemId = item.id, type = SERIES)
        every { watchlistRepository.create(clubId, memberId, item.id) } returns expected

        assertEquals(expected, watchlistService.addEntry(clubId, memberId, SERIES, "1396"))
        coVerify { seriesService.importCatalogEpisodes(item.id) }
    }

    @Test
    fun `addEntry doesn't wait for a series' episodes, and a failed import doesn't undo it`(): Unit = runBlocking {
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        val item = mediaItem().copy(type = SERIES)
        coEvery { seriesService.findOrCreateCatalogMediaItem(1396) } returns item
        val tmdbAnswer = CompletableDeferred<Int>()
        coEvery { seriesService.importCatalogEpisodes(item.id) } coAnswers { tmdbAnswer.await() }
        val expected = entry(mediaItemId = item.id, type = SERIES)
        every { watchlistRepository.create(clubId, memberId, item.id) } returns expected

        assertEquals(expected, watchlistService.addEntry(clubId, memberId, SERIES, "1396"))
        tmdbAnswer.completeExceptionally(RuntimeException("TMDB is down"))
        assertEquals(expected, watchlistService.addEntry(clubId, memberId, SERIES, "1396"))
    }

    @Test
    fun `addEntry imports nothing for a movie or a duplicate series`(): Unit = runBlocking {
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        val movie = mediaItem()
        val series = mediaItem().copy(type = SERIES)
        coEvery { movieService.findOrCreateCatalogMediaItem(438631) } returns movie
        coEvery { seriesService.findOrCreateCatalogMediaItem(1396) } returns series
        every { watchlistRepository.create(clubId, memberId, movie.id) } returns entry(mediaItemId = movie.id)
        every { watchlistRepository.findByClubMemberAndMediaItem(clubId, memberId, series.id) } returns
            entry(mediaItemId = series.id, type = SERIES)

        watchlistService.addEntry(clubId, memberId, MOVIE, "438631")
        assertFailsWith<BadRequestException> { watchlistService.addEntry(clubId, memberId, SERIES, "1396") }

        coVerify(exactly = 0) { seriesService.importCatalogEpisodes(any()) }
    }

    @Test
    fun `addEntry throws BadRequestException when this member already has the media item in their watchlist`(): Unit =
        runBlocking {
            every { clubService.requireMembership(clubId, memberId) } returns membership()
            val item = mediaItem()
            coEvery { movieService.findOrCreateCatalogMediaItem(438631) } returns item
            every { watchlistRepository.findByClubMemberAndMediaItem(clubId, memberId, item.id) } returns entry(mediaItemId = item.id)

            assertFailsWith<BadRequestException> { watchlistService.addEntry(clubId, memberId, MOVIE, "438631") }
        }

    /** Any club member may add to any other member's watchlist -- same not-owner-restricted posture as
     * `moveEntry`/`moveEntryToMeeting`. The entry is created, and the duplicate check runs, against
     * `targetMemberId`, not the caller. */
    @Test
    fun `addEntry creates the entry under targetMemberId, not the acting member, when adding to someone else's list`(): Unit =
        runBlocking {
            val targetMemberId = Uuid.random()
            every { clubService.requireMembership(clubId, memberId) } returns membership()
            every { clubService.requireMembership(clubId, targetMemberId) } returns membership(targetMemberId)
            val item = mediaItem()
            coEvery { movieService.findOrCreateCatalogMediaItem(438631) } returns item

            val expected = entry(mediaItemId = item.id, memberId = targetMemberId)
            every { watchlistRepository.create(clubId, targetMemberId, item.id) } returns expected

            assertEquals(expected, watchlistService.addEntry(clubId, memberId, MOVIE, "438631", targetMemberId))
            verify { watchlistRepository.findByClubMemberAndMediaItem(clubId, targetMemberId, item.id) }
        }

    @Test
    fun `deleteEntry throws ForbiddenException when acting member is not the owner`() {
        val entryId = Uuid.random()
        val ownerId = Uuid.random()

        every { watchlistRepository.findById(entryId) } returns entry(id = entryId, memberId = ownerId)
        every { clubService.requireMembership(clubId, memberId) } returns membership()

        assertFailsWith<ForbiddenException> { watchlistService.deleteEntry(entryId, memberId) }
        verify(exactly = 0) { watchlistRepository.delete(any()) }
    }

    @Test
    fun `moveEntry swaps positions with the adjacent entry in the same owner's list, even when acting member isn't the owner`(): Unit =
        runBlocking {
            val entryId = Uuid.random()
            val otherId = Uuid.random()
            val ownerId = Uuid.random()
            val current = entry(id = entryId, memberId = ownerId, position = 1)
            val other = entry(id = otherId, memberId = ownerId, position = 0)

            every { watchlistRepository.findById(entryId) } returns current
            every { clubService.requireMembership(clubId, memberId) } returns membership()
            every { watchlistRepository.listByClub(clubId) } returns listOf(other, current)
            every { watchlistRepository.updatePosition(entryId, 0) } returns current.copy(position = 0)
            every { watchlistRepository.updatePosition(otherId, 1) } returns other.copy(position = 1)

            watchlistService.moveEntry(entryId, memberId, 0)

            verify { watchlistRepository.updatePosition(entryId, 0) }
            verify { watchlistRepository.updatePosition(otherId, 1) }
        }

    @Test
    fun `moveEntry logs the position change`(): Unit = runBlocking {
        val entryId = Uuid.random()
        val otherId = Uuid.random()
        val ownerId = Uuid.random()
        val current = entry(id = entryId, memberId = ownerId, position = 1)
        val other = entry(id = otherId, memberId = ownerId, position = 0)

        every { watchlistRepository.findById(entryId) } returns current
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { watchlistRepository.listByClub(clubId) } returns listOf(other, current)
        every { watchlistRepository.updatePosition(entryId, 0) } returns current.copy(position = 0)
        every { watchlistRepository.updatePosition(otherId, 1) } returns other.copy(position = 1)

        watchlistService.moveEntry(entryId, memberId, 0)

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = WATCHLIST_ENTRY,
                entityId = entryId,
                field = "position",
                changedBy = memberId,
                subjectMemberId = ownerId,
                oldValue = mapOf("position" to "1"),
                newValue = mapOf("position" to "0"),
            )
        }
    }

    @Test
    fun `moveEntry swaps across movie and series entries, since they now share one mixed list per member`(): Unit = runBlocking {
        val entryId = Uuid.random()
        val otherId = Uuid.random()
        val ownerId = Uuid.random()
        val current = entry(id = entryId, memberId = ownerId, position = 1, type = MOVIE)
        val other = entry(id = otherId, memberId = ownerId, position = 0, type = SERIES)

        every { watchlistRepository.findById(entryId) } returns current
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { watchlistRepository.listByClub(clubId) } returns listOf(other, current)
        every { watchlistRepository.updatePosition(entryId, 0) } returns current.copy(position = 0)
        every { watchlistRepository.updatePosition(otherId, 1) } returns other.copy(position = 1)

        watchlistService.moveEntry(entryId, memberId, 0)

        verify { watchlistRepository.updatePosition(entryId, 0) }
        verify { watchlistRepository.updatePosition(otherId, 1) }
    }

    @Test
    fun `moveEntry shifts every sibling in between in one call, not just the adjacent one`(): Unit = runBlocking {
        val entryId = Uuid.random()
        val ownerId = Uuid.random()
        val current = entry(id = entryId, memberId = ownerId, position = 0)
        val second = entry(id = Uuid.random(), memberId = ownerId, position = 1)
        val third = entry(id = Uuid.random(), memberId = ownerId, position = 2)

        every { watchlistRepository.findById(entryId) } returns current
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { watchlistRepository.listByClub(clubId) } returns listOf(current, second, third)
        every { watchlistRepository.updatePosition(any(), any()) } answers { current }

        watchlistService.moveEntry(entryId, memberId, 2)

        verify { watchlistRepository.updatePosition(second.id, 0) }
        verify { watchlistRepository.updatePosition(third.id, 1) }
        verify { watchlistRepository.updatePosition(entryId, 2) }
    }

    @Test
    fun `moveEntry never swaps across a different member's list, even with an adjacent position`(): Unit = runBlocking {
        val entryId = Uuid.random()
        val otherMembersEntryId = Uuid.random()
        val current = entry(id = entryId, position = 1)
        val otherMembersEntry = entry(id = otherMembersEntryId, memberId = Uuid.random(), position = 0)

        every { watchlistRepository.findById(entryId) } returns current
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { watchlistRepository.listByClub(clubId) } returns listOf(otherMembersEntry, current)

        watchlistService.moveEntry(entryId, memberId, 0)

        verify(exactly = 0) { watchlistRepository.updatePosition(any(), any()) }
    }

    @Test
    fun `moveEntry clamps an out-of-bounds target position instead of failing`(): Unit = runBlocking {
        val entryId = Uuid.random()
        val current = entry(id = entryId, position = 0)

        every { watchlistRepository.findById(entryId) } returns current
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { watchlistRepository.listByClub(clubId) } returns listOf(current)

        watchlistService.moveEntry(entryId, memberId, 5)

        verify(exactly = 0) { watchlistRepository.updatePosition(any(), any()) }
    }

    @Test
    fun `deleteEntry throws NotFoundException when entry is missing`() {
        val entryId = Uuid.random()
        every { watchlistRepository.findById(entryId) } returns null

        assertFailsWith<NotFoundException> { watchlistService.deleteEntry(entryId, memberId) }
    }

    @Test
    fun `deleteEntry logs the deletion`() {
        val entryId = Uuid.random()
        val current = entry(id = entryId, memberId = memberId, type = MOVIE)
        every { watchlistRepository.findById(entryId) } returns current
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        every { watchlistRepository.delete(entryId) } returns Unit

        watchlistService.deleteEntry(entryId, memberId)

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = WATCHLIST_ENTRY,
                entityId = entryId,
                field = "deleted",
                changedBy = memberId,
                subjectMemberId = memberId,
                oldValue = mapOf("mediaItemId" to current.mediaItemId.toString(), "type" to "MOVIE"),
            )
        }
    }

    @Test
    fun `moveEntryToMeeting adds the movie to the meeting and deletes the entry, even when acting member isn't the owner`(): Unit =
        runBlocking {
            val entryId = Uuid.random()
            val meetingId = Uuid.random()
            val ownerId = Uuid.random()
            val movieEntry = entry(id = entryId, memberId = ownerId, type = MOVIE)
            val createdMovie = mockk<MovieRow>()

            every { watchlistRepository.findById(entryId) } returns movieEntry
            every { clubService.requireMembership(clubId, memberId) } returns membership()
            coEvery { movieService.addMovie(meetingId, memberId, movieEntry.imdbId) } returns createdMovie
            every { watchlistRepository.delete(entryId) } returns Unit

            val result = watchlistService.moveEntryToMeeting(entryId, meetingId, memberId)

            assertEquals(createdMovie, result)
            verify { watchlistRepository.delete(entryId) }
        }

    @Test
    fun `moveEntryToMeeting logs the entry's deletion`(): Unit = runBlocking {
        val entryId = Uuid.random()
        val meetingId = Uuid.random()
        val ownerId = Uuid.random()
        val movieEntry = entry(id = entryId, memberId = ownerId, type = MOVIE)
        val createdMovie = mockk<MovieRow>()

        every { watchlistRepository.findById(entryId) } returns movieEntry
        every { clubService.requireMembership(clubId, memberId) } returns membership()
        coEvery { movieService.addMovie(meetingId, memberId, movieEntry.imdbId) } returns createdMovie
        every { watchlistRepository.delete(entryId) } returns Unit

        watchlistService.moveEntryToMeeting(entryId, meetingId, memberId)

        verify {
            auditLogService.record(
                clubId = clubId,
                entityType = WATCHLIST_ENTRY,
                entityId = entryId,
                field = "deleted",
                changedBy = memberId,
                subjectMemberId = ownerId,
                oldValue = mapOf("mediaItemId" to movieEntry.mediaItemId.toString(), "type" to "MOVIE"),
            )
        }
    }

    @Test
    fun `moveEntryToMeeting throws BadRequestException for a series entry`(): Unit = runBlocking {
        val entryId = Uuid.random()
        val seriesEntry = entry(id = entryId, type = SERIES)

        every { watchlistRepository.findById(entryId) } returns seriesEntry
        every { clubService.requireMembership(clubId, memberId) } returns membership()

        assertFailsWith<BadRequestException> { watchlistService.moveEntryToMeeting(entryId, Uuid.random(), memberId) }
        verify(exactly = 0) { watchlistRepository.delete(any()) }
    }

    @Test
    fun `moveEntryToMeeting throws NotFoundException when entry is missing`(): Unit = runBlocking {
        val entryId = Uuid.random()
        every { watchlistRepository.findById(entryId) } returns null

        assertFailsWith<NotFoundException> { watchlistService.moveEntryToMeeting(entryId, Uuid.random(), memberId) }
    }

    @Test
    fun `scheduleSeries keeps the entry while episodes are left, and removes it after the last one`() {
        val entry = entry(memberId = Uuid.random(), type = SERIES)
        val seriesId = Uuid.random()
        val plan = mapOf(Uuid.random() to listOf(Uuid.random()))
        every { watchlistRepository.findById(entry.id) } returns entry
        every { seriesRepository.findCatalogByMediaItemId(entry.mediaItemId) } returns
            mockk { every { globalSeriesId } returns seriesId }
        every { episodeService.schedule(clubId, memberId, plan, entry.memberId) } just Runs
        every { episodeService.hasUnscheduledEpisodes(clubId, seriesId) } returnsMany listOf(true, false)
        every { watchlistRepository.delete(entry.id) } just Runs

        assertFalse(watchlistService.scheduleSeries(entry.id, memberId, plan))
        verify(exactly = 0) { watchlistRepository.delete(any()) }

        assertTrue(watchlistService.scheduleSeries(entry.id, memberId, plan))
        verify(exactly = 1) { watchlistRepository.delete(entry.id) }
    }

    @Test
    fun `scheduleSeries keeps the entry when scheduling fails, and rejects movies`() {
        val series = entry(type = SERIES)
        val movie = entry(type = MOVIE)
        every { watchlistRepository.findById(series.id) } returns series
        every { watchlistRepository.findById(movie.id) } returns movie
        every { seriesRepository.findCatalogByMediaItemId(series.mediaItemId) } returns mockk()
        every { episodeService.schedule(any(), any(), any(), any()) } throws ForbiddenException("Not a member of this club")

        assertFailsWith<ForbiddenException> { watchlistService.scheduleSeries(series.id, memberId, emptyMap()) }
        assertFailsWith<BadRequestException> { watchlistService.scheduleSeries(movie.id, memberId, emptyMap()) }
        verify(exactly = 0) { watchlistRepository.delete(any()) }
    }

    @Test
    fun `listEntries returns entries visible to any club member, not just owners`(): Unit = runBlocking {
        every { clubService.readScope(clubId, memberId) } returns ReadScope(memberId, lazyOf(emptyList()))

        val entries = listOf(entry(memberId = Uuid.random()), entry(memberId = memberId))
        every { watchlistRepository.listByClub(clubId) } returns entries

        assertEquals(entries, watchlistService.listEntries(clubId, memberId))
    }

    @Test
    fun `listEntries fills in originalLanguage and translations from the movie catalog for a movie entry`(): Unit = runBlocking {
        every { clubService.readScope(clubId, memberId) } returns ReadScope(memberId, lazyOf(emptyList()))

        val movieEntry = entry(type = MOVIE)
        every { watchlistRepository.listByClub(clubId) } returns listOf(movieEntry)
        val info = CatalogTitleInfo("en", listOf(Translation("pt", "BR", "Portuguese", "Duna")))
        every { movieRepository.findCatalogTitleInfoByMediaItemIds(listOf(movieEntry.mediaItemId)) } returns
            mapOf(movieEntry.mediaItemId to info)

        val result = watchlistService.listEntries(clubId, memberId).single()

        assertEquals("en", result.originalLanguage)
        assertEquals(info.translations, result.translations)
    }

    @Test
    fun `listEntries fills in originalLanguage and translations from the series catalog for a series entry`(): Unit = runBlocking {
        every { clubService.readScope(clubId, memberId) } returns ReadScope(memberId, lazyOf(emptyList()))

        val seriesEntry = entry(type = SERIES)
        every { watchlistRepository.listByClub(clubId) } returns listOf(seriesEntry)
        val info = CatalogTitleInfo("ja", listOf(Translation("en", "US", "English", "Cowboy Bebop")))
        every { seriesRepository.findCatalogTitleInfoByMediaItemIds(listOf(seriesEntry.mediaItemId)) } returns
            mapOf(seriesEntry.mediaItemId to info)

        val result = watchlistService.listEntries(clubId, memberId).single()

        assertEquals("ja", result.originalLanguage)
        assertEquals(info.translations, result.translations)
    }

    /** Production bug: an entry added before `fetchMovieMediaItem`/`fetchSeriesMediaItem` created real catalog
     * rows had a MediaItem but nothing in `Movies`, so `resolveTitle` ignored language preferences forever.
     * `listEntries` now self-heals this on the next load. */
    @Test
    fun `listEntries backfills a missing catalog row on the fly and returns its language info`(): Unit = runBlocking {
        every { clubService.readScope(clubId, memberId) } returns ReadScope(memberId, lazyOf(emptyList()))

        val movieEntry = entry(type = MOVIE)
        every { watchlistRepository.listByClub(clubId) } returns listOf(movieEntry)
        val info = CatalogTitleInfo("en", listOf(Translation("pt", "BR", "Portuguese", "Duna")))
        every { movieRepository.findCatalogTitleInfoByMediaItemIds(listOf(movieEntry.mediaItemId)) } returnsMany
            listOf(emptyMap(), mapOf(movieEntry.mediaItemId to info))
        coEvery { movieService.refreshByImdbId(movieEntry.imdbId) } returns mediaItem()

        val result = watchlistService.listEntries(clubId, memberId).single()

        assertEquals("en", result.originalLanguage)
        assertEquals(info.translations, result.translations)
        coVerify { movieService.refreshByImdbId(movieEntry.imdbId) }
    }

    @Test
    fun `listEntries leaves originalLanguage null when the backfill attempt itself fails`(): Unit = runBlocking {
        every { clubService.readScope(clubId, memberId) } returns ReadScope(memberId, lazyOf(emptyList()))

        val movieEntry = entry(type = MOVIE)
        every { watchlistRepository.listByClub(clubId) } returns listOf(movieEntry)
        every { movieRepository.findCatalogTitleInfoByMediaItemIds(listOf(movieEntry.mediaItemId)) } returns emptyMap()
        coEvery { movieService.refreshByImdbId(movieEntry.imdbId) } throws BadRequestException("Could not find TMDB metadata")

        val result = watchlistService.listEntries(clubId, memberId).single()

        assertEquals(null, result.originalLanguage)
        assertEquals(emptyList(), result.translations)
    }

    private fun membership(memberId: Uuid = this.memberId) = ClubMembershipRow(clubId, memberId, MEMBER, 0, Clock.System.now())

    private fun mediaItem(id: Uuid = Uuid.random()) = MediaItemRow(
        id = id,
        type = MOVIE,
        imdbId = "tt1160419",
        title = "Dune",
        createdAt = Clock.System.now(),
    )

    private fun entry(
        id: Uuid = Uuid.random(),
        memberId: Uuid = this.memberId,
        mediaItemId: Uuid = Uuid.random(),
        position: Int = 0,
        type: MediaItemType = SERIES,
    ) = WatchlistEntryRow(
        id = id,
        clubId = clubId,
        memberId = memberId,
        mediaItemId = mediaItemId,
        type = type,
        title = "Dune",
        imdbId = "tt1160419",
        position = position,
        createdAt = Clock.System.now(),
    )
}
