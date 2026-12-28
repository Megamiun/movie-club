package br.com.gabryel.movieclub.db.repositories.exposed

import br.com.gabryel.movieclub.db.DisplayTitlePreference
import br.com.gabryel.movieclub.db.DisplayTitlePreference.ORIGINAL
import br.com.gabryel.movieclub.db.MediaItemType.MOVIE
import br.com.gabryel.movieclub.db.repositories.MovieRepository
import br.com.gabryel.movieclub.db.repositories.dto.CatalogTitleInfo
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.RefreshCandidateRow
import br.com.gabryel.movieclub.db.repositories.dto.TmdbMovieMetadata
import br.com.gabryel.movieclub.db.tables.MediaItems
import br.com.gabryel.movieclub.db.tables.MeetingMovies
import br.com.gabryel.movieclub.db.tables.MemberMovieReviews
import br.com.gabryel.movieclub.db.tables.Movies
import br.com.gabryel.movieclub.db.tables.People
import br.com.gabryel.movieclub.db.tables.WatchlistEntries
import kotlinx.datetime.LocalDate
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.greater
import org.jetbrains.exposed.v1.core.greaterEq
import org.jetbrains.exposed.v1.core.inList
import org.jetbrains.exposed.v1.core.innerJoin
import org.jetbrains.exposed.v1.core.isNotNull
import org.jetbrains.exposed.v1.core.isNull
import org.jetbrains.exposed.v1.core.leftJoin
import org.jetbrains.exposed.v1.core.less
import org.jetbrains.exposed.v1.core.or
import org.jetbrains.exposed.v1.core.statements.UpdateBuilder
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.transactions.transaction
import org.jetbrains.exposed.v1.jdbc.update
import org.jetbrains.exposed.v1.jdbc.upsert
import kotlin.time.Clock
import kotlin.time.Instant
import kotlin.uuid.Uuid

class ExposedMovieRepository : MovieRepository {
    override fun create(
        meetingId: Uuid,
        chosenById: Uuid,
        imdbId: String,
        metadata: TmdbMovieMetadata,
        mediaItemId: Uuid?,
        watchLink: String?,
    ): MovieRow = transaction {
        val movieId = findOrCreateMovie(imdbId, metadata, mediaItemId)
        val pickId = MeetingMovies.insert {
            it[MeetingMovies.meetingId] = meetingId
            it[MeetingMovies.movieId] = movieId
            it[MeetingMovies.chosenById] = chosenById
            it[MeetingMovies.displayTitlePreference] = ORIGINAL
            it[MeetingMovies.watchLink] = watchLink
            it[MeetingMovies.createdAt] = Clock.System.now()
        }[MeetingMovies.id].value

        findById(pickId)!!
    }

    override fun findOrCreateCatalogEntry(imdbId: String, metadata: TmdbMovieMetadata, mediaItemId: Uuid?): Uuid = transaction {
        findOrCreateMovie(imdbId, metadata, mediaItemId)
    }

    override fun findById(id: Uuid): MovieRow? = transaction {
        joined()
            .selectAll()
            .where { MeetingMovies.id eq id }
            .map(::toRow)
            .singleOrNull()
    }

    override fun findByMeetingAndImdbId(meetingId: Uuid, imdbId: String): MovieRow? = transaction {
        joined()
            .selectAll()
            .where { (MeetingMovies.meetingId eq meetingId) and (Movies.imdbId eq imdbId) }
            .map(::toRow)
            .singleOrNull()
    }

    /** Orders by release date, then title, then creation time. Unreleased rows sort last. */
    override fun listByMeeting(meetingId: Uuid): List<MovieRow> = transaction {
        joined()
            .selectAll()
            .where { MeetingMovies.meetingId eq meetingId }
            .orderBy(Movies.releaseDate to SortOrder.ASC)
            .orderBy(Movies.originalTitle to SortOrder.ASC)
            .orderBy(MeetingMovies.createdAt to SortOrder.ASC)
            .map(::toRow)
    }

    /** Batched [listByMeeting]. Order within each meeting is preserved. */
    override fun listByMeetings(meetingIds: List<Uuid>): List<MovieRow> {
        if (meetingIds.isEmpty()) return emptyList()
        return transaction {
            joined()
                .selectAll()
                .where { MeetingMovies.meetingId inList meetingIds }
                .orderBy(Movies.releaseDate to SortOrder.ASC)
                .orderBy(Movies.originalTitle to SortOrder.ASC)
                .orderBy(MeetingMovies.createdAt to SortOrder.ASC)
                .map(::toRow)
        }
    }

    override fun updateMeeting(movieId: Uuid, newMeetingId: Uuid): MovieRow = transaction {
        MeetingMovies.update({ MeetingMovies.id eq movieId }) {
            it[MeetingMovies.meetingId] = newMeetingId
        }
        findById(movieId)!!
    }

    override fun updateDisplayTitle(
        movieId: Uuid,
        customTitle: String?,
        preference: DisplayTitlePreference,
        displayLanguageCode: String?,
    ): MovieRow = transaction {
        MeetingMovies.update({ MeetingMovies.id eq movieId }) {
            it[MeetingMovies.customTitle] = customTitle
            it[MeetingMovies.displayTitlePreference] = preference
            it[MeetingMovies.displayLanguageCode] = displayLanguageCode
        }
        findById(movieId)!!
    }

    override fun updateWatchLink(movieId: Uuid, watchLink: String?): MovieRow = transaction {
        MeetingMovies.update({ MeetingMovies.id eq movieId }) {
            it[MeetingMovies.watchLink] = watchLink
        }
        findById(movieId)!!
    }

    /** Refreshes the global catalog row, so every pick of this movie gets the new metadata. */
    override fun updateTmdbMetadata(movieId: Uuid, metadata: TmdbMovieMetadata, mediaItemId: Uuid?): MovieRow = transaction {
        val globalMovieId = MeetingMovies
            .selectAll()
            .where { MeetingMovies.id eq movieId }
            .map { it[MeetingMovies.movieId].value }
            .single()
        Movies.update({ Movies.id eq globalMovieId }) {
            it.applyTmdbMetadata(metadata, mediaItemId)
        }
        findById(movieId)!!
    }

    override fun findCatalogTitleInfoByMediaItemIds(mediaItemIds: List<Uuid>): Map<Uuid, CatalogTitleInfo> {
        if (mediaItemIds.isEmpty()) return emptyMap()
        return transaction {
            Movies.selectAll()
                .where { Movies.mediaItemId inList mediaItemIds }
                .associate { row ->
                    row[Movies.mediaItemId]!!.value to CatalogTitleInfo(
                        row[Movies.originalLanguage],
                        row[Movies.translations],
                        row[Movies.originCountry],
                    )
                }
        }
    }

    /** Refresh candidates, with NULLS FIRST so never-fetched rows come first. */
    override fun findRefreshCandidates(
        limit: Int,
        today: LocalDate,
        staleBefore: Instant,
        recentReleaseSince: LocalDate,
    ): List<RefreshCandidateRow> = transaction {
        Movies.selectAll()
            .where {
                Movies.metadataFetchedAt.isNull() or
                    (Movies.releaseDate greaterEq recentReleaseSince) or
                    (Movies.metadataFetchedAt less staleBefore)
            }
            .orderBy(
                (Movies.releaseDate.isNotNull() and (Movies.releaseDate greater today)) to SortOrder.ASC,
                Movies.imdbRating.isNull() to SortOrder.DESC,
                Movies.metadataFetchedAt to SortOrder.ASC_NULLS_FIRST,
            )
            .limit(limit)
            .map {
                RefreshCandidateRow(
                    id = it[Movies.id].value,
                    imdbId = it[Movies.imdbId],
                    tmdbId = it[Movies.tmdbId],
                    imdbRating = it[Movies.imdbRating],
                    metadataFetchedAt = it[Movies.metadataFetchedAt],
                    isUnreleased = it[Movies.releaseDate]?.let { date -> date > today } ?: false,
                )
            }
    }

    override fun count(): Long = transaction { Movies.selectAll().count() }

    override fun findWatchlistOnlyCandidates(limit: Int): List<RefreshCandidateRow> = transaction {
        MediaItems.innerJoin(WatchlistEntries).leftJoin(Movies)
            .selectAll()
            .withDistinct()
            .where { (MediaItems.type eq MOVIE) and Movies.id.isNull() }
            .limit(limit)
            .map {
                RefreshCandidateRow(
                    id = it[MediaItems.id].value,
                    imdbId = it[MediaItems.imdbId],
                    tmdbId = it[MediaItems.tmdbId],
                )
            }
    }

    /** Deletes only this pick. The shared catalog row and its reviews stay. */
    override fun delete(movieId: Uuid) {
        transaction {
            MeetingMovies.deleteWhere { MeetingMovies.id eq movieId }
        }
    }

    override fun upsertReview(
        movieId: Uuid,
        memberId: Uuid,
        qualityOptionId: Uuid?,
        sentimentOptionId: Uuid?,
        comment: String?,
    ): MovieReviewRow = transaction {
        val exists = findReview(movieId, memberId) != null
        if (exists) {
            MemberMovieReviews.update({
                (MemberMovieReviews.movieId eq movieId) and (MemberMovieReviews.memberId eq memberId)
            }) {
                it[MemberMovieReviews.qualityOptionId] = qualityOptionId
                it[MemberMovieReviews.sentimentOptionId] = sentimentOptionId
                it[MemberMovieReviews.comment] = comment
            }
        } else {
            MemberMovieReviews.insert {
                it[MemberMovieReviews.movieId] = movieId
                it[MemberMovieReviews.memberId] = memberId
                it[MemberMovieReviews.qualityOptionId] = qualityOptionId
                it[MemberMovieReviews.sentimentOptionId] = sentimentOptionId
                it[MemberMovieReviews.comment] = comment
            }
        }
        findReview(movieId, memberId)!!
    }

    /** Atomic upsert, so two first-time PATCHes can't race into a duplicate insert. */
    override fun updateReviewQuality(movieId: Uuid, memberId: Uuid, qualityOptionId: Uuid?): MovieReviewRow = transaction {
        MemberMovieReviews.upsert(
            MemberMovieReviews.movieId,
            MemberMovieReviews.memberId,
            onUpdate = { it[MemberMovieReviews.qualityOptionId] = qualityOptionId },
        ) {
            it[MemberMovieReviews.movieId] = movieId
            it[MemberMovieReviews.memberId] = memberId
            it[MemberMovieReviews.qualityOptionId] = qualityOptionId
        }
        findReview(movieId, memberId)!!
    }

    /** Same as [updateReviewQuality], for [sentimentOptionId] instead. */
    override fun updateReviewSentiment(movieId: Uuid, memberId: Uuid, sentimentOptionId: Uuid?): MovieReviewRow = transaction {
        MemberMovieReviews.upsert(
            MemberMovieReviews.movieId,
            MemberMovieReviews.memberId,
            onUpdate = { it[MemberMovieReviews.sentimentOptionId] = sentimentOptionId },
        ) {
            it[MemberMovieReviews.movieId] = movieId
            it[MemberMovieReviews.memberId] = memberId
            it[MemberMovieReviews.sentimentOptionId] = sentimentOptionId
        }
        findReview(movieId, memberId)!!
    }

    override fun findReview(movieId: Uuid, memberId: Uuid): MovieReviewRow? = transaction {
        MemberMovieReviews
            .selectAll()
            .where { (MemberMovieReviews.movieId eq movieId) and (MemberMovieReviews.memberId eq memberId) }
            .map(::toReviewRow)
            .singleOrNull()
    }

    override fun listReviews(movieId: Uuid): List<MovieReviewRow> = transaction {
        MemberMovieReviews
            .selectAll()
            .where { MemberMovieReviews.movieId eq movieId }
            .map(::toReviewRow)
    }

    override fun listReviewsByMovies(movieIds: List<Uuid>): List<MovieReviewRow> {
        if (movieIds.isEmpty()) return emptyList()
        return transaction {
            MemberMovieReviews
                .selectAll()
                .where { MemberMovieReviews.movieId inList movieIds }
                .map(::toReviewRow)
        }
    }

    override fun reassignRatingOption(oldOptionId: Uuid, newOptionId: Uuid): Unit = transaction {
        MemberMovieReviews.update({ MemberMovieReviews.qualityOptionId eq oldOptionId }) {
            it[MemberMovieReviews.qualityOptionId] = newOptionId
        }
        MemberMovieReviews.update({ MemberMovieReviews.sentimentOptionId eq oldOptionId }) {
            it[MemberMovieReviews.sentimentOptionId] = newOptionId
        }
    }

    /** Creates the catalog row for [imdbId], or overwrites it with [metadata]. */
    private fun findOrCreateMovie(imdbId: String, metadata: TmdbMovieMetadata, mediaItemId: Uuid?): Uuid {
        val existing = Movies
            .selectAll()
            .where { Movies.imdbId eq imdbId }
            .map { it[Movies.id].value }
            .singleOrNull()

        if (existing != null) {
            Movies.update({ Movies.id eq existing }) { it.applyTmdbMetadata(metadata, mediaItemId) }
            return existing
        }

        return Movies.insert {
            it[Movies.imdbId] = imdbId
            it[Movies.createdAt] = Clock.System.now()
            it.applyTmdbMetadata(metadata, mediaItemId)
        }[Movies.id].value
    }

    private fun joined() = MeetingMovies.innerJoin(Movies).leftJoin(People).leftJoin(MediaItems)

    private fun toRow(row: ResultRow) = MovieRow(
        id = row[MeetingMovies.id].value,
        globalMovieId = row[MeetingMovies.movieId].value,
        meetingId = row[MeetingMovies.meetingId].value,
        chosenById = row[MeetingMovies.chosenById].value,
        imdbId = row[Movies.imdbId],
        tmdbId = row[Movies.tmdbId],
        originalTitle = row[Movies.originalTitle],
        originalLanguage = row[Movies.originalLanguage],
        translations = row[Movies.translations],
        customTitle = row[MeetingMovies.customTitle],
        displayTitlePreference = row[MeetingMovies.displayTitlePreference],
        displayLanguageCode = row[MeetingMovies.displayLanguageCode],
        year = row[Movies.year],
        director = row.getOrNull(People.name),
        directorImdbId = row.getOrNull(People.imdbId),
        runtimeMinutes = row[Movies.runtimeMinutes],
        genre = row[Movies.genre],
        originCountry = row[Movies.originCountry],
        productionCountries = row[Movies.productionCountries],
        imdbRating = row[Movies.imdbRating],
        posterS3Key = row[Movies.posterS3Key],
        posterUrl = row.getOrNull(MediaItems.posterUrl),
        watchLink = row[MeetingMovies.watchLink],
        metadataFetchedAt = row[Movies.metadataFetchedAt],
        mediaItemId = row[Movies.mediaItemId]?.value,
        createdAt = row[MeetingMovies.createdAt],
    )

    private fun toReviewRow(row: ResultRow) = MovieReviewRow(
        movieId = row[MemberMovieReviews.movieId].value,
        memberId = row[MemberMovieReviews.memberId].value,
        qualityOptionId = row[MemberMovieReviews.qualityOptionId]?.value,
        sentimentOptionId = row[MemberMovieReviews.sentimentOptionId]?.value,
        comment = row[MemberMovieReviews.comment],
    )
}

/** Shared by insert and update statements. */
private fun UpdateBuilder<*>.applyTmdbMetadata(metadata: TmdbMovieMetadata, mediaItemId: Uuid?) {
    this[Movies.tmdbId] = metadata.tmdbId
    this[Movies.originalTitle] = metadata.originalTitle
    this[Movies.originalLanguage] = metadata.originalLanguage
    this[Movies.translations] = metadata.translations
    this[Movies.year] = metadata.year
    this[Movies.releaseDate] = metadata.releaseDate
    this[Movies.directorPersonId] = metadata.directorPersonId
    this[Movies.runtimeMinutes] = metadata.runtimeMinutes
    this[Movies.genre] = metadata.genre
    this[Movies.originCountry] = metadata.originCountry
    this[Movies.productionCountries] = metadata.productionCountries
    this[Movies.imdbRating] = metadata.imdbRating
    this[Movies.metadataFetchedAt] = metadata.metadataFetchedAt
    this[Movies.mediaItemId] = mediaItemId
}
