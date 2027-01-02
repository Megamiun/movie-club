package br.com.gabryel.movieclub.db.repositories.exposed

import br.com.gabryel.movieclub.db.DisplayTitlePreference
import br.com.gabryel.movieclub.db.DisplayTitlePreference.ORIGINAL
import br.com.gabryel.movieclub.db.MediaItemType.SERIES
import br.com.gabryel.movieclub.db.repositories.SeriesRepository
import br.com.gabryel.movieclub.db.repositories.dto.CatalogTitleInfo
import br.com.gabryel.movieclub.db.repositories.dto.RefreshCandidateRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesCatalogRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesRow
import br.com.gabryel.movieclub.db.repositories.dto.TmdbSeriesMetadata
import br.com.gabryel.movieclub.db.tables.ClubMembers
import br.com.gabryel.movieclub.db.tables.ClubSeries
import br.com.gabryel.movieclub.db.tables.MediaItems
import br.com.gabryel.movieclub.db.tables.MemberSeriesReviews
import br.com.gabryel.movieclub.db.tables.People
import br.com.gabryel.movieclub.db.tables.Series
import br.com.gabryel.movieclub.db.tables.WatchlistEntries
import kotlinx.datetime.LocalDate
import org.jetbrains.exposed.v1.core.Op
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
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.insertIgnore
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.transactions.transaction
import org.jetbrains.exposed.v1.jdbc.update
import org.jetbrains.exposed.v1.jdbc.upsert
import kotlin.time.Clock
import kotlin.time.Instant
import kotlin.uuid.Uuid

class ExposedSeriesRepository : SeriesRepository {
    override fun create(
        clubId: Uuid,
        chosenById: Uuid,
        imdbId: String,
        metadata: TmdbSeriesMetadata,
        mediaItemId: Uuid?,
    ): SeriesRow = transaction {
        val seriesId = findOrCreateSeries(imdbId, metadata, mediaItemId)
        val pickId = ClubSeries
            .insert {
                it[ClubSeries.clubId] = clubId
                it[ClubSeries.seriesId] = seriesId
                it[ClubSeries.chosenById] = chosenById
                it[ClubSeries.displayTitlePreference] = ORIGINAL
                it[ClubSeries.createdAt] = Clock.System.now()
            }[ClubSeries.id]
            .value
        findById(pickId)!!
    }

    override fun follow(clubId: Uuid, chosenById: Uuid, globalSeriesId: Uuid) {
        transaction {
            ClubSeries.insertIgnore {
                it[ClubSeries.clubId] = clubId
                it[ClubSeries.seriesId] = globalSeriesId
                it[ClubSeries.chosenById] = chosenById
                it[ClubSeries.displayTitlePreference] = ORIGINAL
                it[ClubSeries.createdAt] = Clock.System.now()
            }
        }
    }

    override fun findOrCreateCatalogEntry(imdbId: String, metadata: TmdbSeriesMetadata, mediaItemId: Uuid?): Uuid = transaction {
        findOrCreateSeries(imdbId, metadata, mediaItemId)
    }

    override fun findById(id: Uuid): SeriesRow? = transaction {
        joined()
            .selectAll()
            .where { ClubSeries.id eq id }
            .map(::toRow)
            .singleOrNull()
    }

    override fun listByClub(clubId: Uuid): List<SeriesRow> = transaction {
        joined()
            .selectAll()
            .where { ClubSeries.clubId eq clubId }
            .map(::toRow)
    }

    override fun findByClubAndImdbId(clubId: Uuid, imdbId: String): SeriesRow? = transaction {
        joined()
            .selectAll()
            .where { (ClubSeries.clubId eq clubId) and (Series.imdbId eq imdbId) }
            .map(::toRow)
            .singleOrNull()
    }

    override fun findByClubAndImdbIds(clubId: Uuid, imdbIds: List<String>): List<SeriesRow> {
        if (imdbIds.isEmpty()) return emptyList()
        return transaction {
            joined()
                .selectAll()
                .where { (ClubSeries.clubId eq clubId) and (Series.imdbId inList imdbIds) }
                .map(::toRow)
        }
    }

    override fun findClubSeriesForMember(seriesId: Uuid, memberId: Uuid): SeriesRow? = transaction {
        joined()
            .innerJoin(ClubMembers, { ClubSeries.clubId }, { ClubMembers.clubId })
            .selectAll()
            .where { (Series.id eq seriesId) and (ClubMembers.memberId eq memberId) }
            .map(::toRow)
            .firstOrNull()
    }

    override fun findCatalogById(globalSeriesId: Uuid): SeriesCatalogRow? = findCatalog(Series.id eq globalSeriesId)

    override fun findCatalogByMediaItemId(mediaItemId: Uuid): SeriesCatalogRow? = findCatalog(Series.mediaItemId eq mediaItemId)

    override fun findCatalogByTmdbId(tmdbId: String): SeriesCatalogRow? = findCatalog(Series.tmdbId eq tmdbId)

    private fun findCatalog(condition: Op<Boolean>): SeriesCatalogRow? = transaction {
        Series.leftJoin(People).leftJoin(MediaItems)
            .selectAll()
            .where { condition }
            .map { row ->
                SeriesCatalogRow(
                    globalSeriesId = row[Series.id].value,
                    imdbId = row[Series.imdbId],
                    tmdbId = row[Series.tmdbId],
                    originalTitle = row[Series.originalTitle],
                    originalLanguage = row[Series.originalLanguage],
                    translations = row[Series.translations],
                    year = row[Series.year],
                    genre = row[Series.genre],
                    originCountry = row[Series.originCountry],
                    productionCountries = row[Series.productionCountries],
                    imdbRating = row[Series.imdbRating],
                    creator = row.getOrNull(People.name),
                    posterUrl = row.getOrNull(MediaItems.posterUrl),
                    status = row[Series.status],
                    mediaItemId = row[Series.mediaItemId]?.value,
                )
            }
            .singleOrNull()
    }

    override fun findGlobalCatalogById(globalSeriesId: Uuid): RefreshCandidateRow? = transaction {
        Series.selectAll()
            .where { Series.id eq globalSeriesId }
            .map {
                RefreshCandidateRow(
                    id = it[Series.id].value,
                    imdbId = it[Series.imdbId],
                    tmdbId = it[Series.tmdbId],
                    imdbRating = it[Series.imdbRating],
                    metadataFetchedAt = it[Series.metadataFetchedAt],
                )
            }
            .singleOrNull()
    }

    override fun updateDisplayTitle(
        seriesId: Uuid,
        customTitle: String?,
        preference: DisplayTitlePreference,
        displayLanguageCode: String?,
    ): SeriesRow = transaction {
        ClubSeries.update({ ClubSeries.id eq seriesId }) {
            it[ClubSeries.customTitle] = customTitle
            it[ClubSeries.displayTitlePreference] = preference
            it[ClubSeries.displayLanguageCode] = displayLanguageCode
        }
        findById(seriesId)!!
    }

    /** Refreshes the shared global catalog row -- updates metadata for every club's pick of this `imdb_id` at once. */
    override fun updateTmdbMetadata(seriesId: Uuid, metadata: TmdbSeriesMetadata, mediaItemId: Uuid?): SeriesRow = transaction {
        val globalSeriesId = ClubSeries
            .selectAll()
            .where { ClubSeries.id eq seriesId }
            .map { it[ClubSeries.seriesId].value }
            .single()
        Series.update({ Series.id eq globalSeriesId }) {
            it.applyTmdbMetadata(metadata, mediaItemId)
        }
        findById(seriesId)!!
    }

    override fun findCatalogTitleInfoByMediaItemIds(mediaItemIds: List<Uuid>): Map<Uuid, CatalogTitleInfo> {
        if (mediaItemIds.isEmpty()) return emptyMap()
        return transaction {
            Series.selectAll()
                .where { Series.mediaItemId inList mediaItemIds }
                .associate { row ->
                    row[Series.mediaItemId]!!.value to CatalogTitleInfo(
                        row[Series.originalLanguage],
                        row[Series.translations],
                        row[Series.originCountry],
                    )
                }
        }
    }

    /** See `ExposedMovieRepository.findRefreshCandidates`'s doc -- identical prioritization logic, Series catalog. */
    override fun findRefreshCandidates(
        limit: Int,
        today: LocalDate,
        staleBefore: Instant,
        recentReleaseSince: LocalDate,
    ): List<RefreshCandidateRow> = transaction {
        Series.selectAll()
            .where {
                Series.metadataFetchedAt.isNull() or
                    (Series.releaseDate greaterEq recentReleaseSince) or
                    (Series.metadataFetchedAt less staleBefore)
            }
            .orderBy(
                (Series.releaseDate.isNotNull() and (Series.releaseDate greater today)) to SortOrder.ASC,
                Series.imdbRating.isNull() to SortOrder.DESC,
                Series.metadataFetchedAt to SortOrder.ASC_NULLS_FIRST,
            )
            .limit(limit)
            .map {
                RefreshCandidateRow(
                    id = it[Series.id].value,
                    imdbId = it[Series.imdbId],
                    tmdbId = it[Series.tmdbId],
                    imdbRating = it[Series.imdbRating],
                    metadataFetchedAt = it[Series.metadataFetchedAt],
                    isUnreleased = it[Series.releaseDate]?.let { date -> date > today } ?: false,
                )
            }
    }

    override fun count(): Long = transaction { Series.selectAll().count() }

    override fun findWatchlistOnlyCandidates(limit: Int): List<RefreshCandidateRow> = transaction {
        MediaItems.innerJoin(WatchlistEntries).leftJoin(Series)
            .selectAll()
            .withDistinct()
            .where { (MediaItems.type eq SERIES) and Series.id.isNull() }
            .limit(limit)
            .map {
                RefreshCandidateRow(
                    id = it[MediaItems.id].value,
                    imdbId = it[MediaItems.imdbId],
                    tmdbId = it[MediaItems.tmdbId],
                )
            }
    }

    override fun upsertReview(
        seriesId: Uuid,
        memberId: Uuid,
        qualityOptionId: Uuid?,
        sentimentOptionId: Uuid?,
        comment: String?,
    ): SeriesReviewRow = transaction {
        val exists = findReview(seriesId, memberId) != null
        if (exists) {
            MemberSeriesReviews.update({
                (MemberSeriesReviews.seriesId eq seriesId) and (MemberSeriesReviews.memberId eq memberId)
            }) {
                it[MemberSeriesReviews.qualityOptionId] = qualityOptionId
                it[MemberSeriesReviews.sentimentOptionId] = sentimentOptionId
                it[MemberSeriesReviews.comment] = comment
            }
        } else {
            MemberSeriesReviews.insert {
                it[MemberSeriesReviews.seriesId] = seriesId
                it[MemberSeriesReviews.memberId] = memberId
                it[MemberSeriesReviews.qualityOptionId] = qualityOptionId
                it[MemberSeriesReviews.sentimentOptionId] = sentimentOptionId
                it[MemberSeriesReviews.comment] = comment
            }
        }
        findReview(seriesId, memberId)!!
    }

    override fun updateReviewQuality(seriesId: Uuid, memberId: Uuid, qualityOptionId: Uuid?): SeriesReviewRow = transaction {
        MemberSeriesReviews.upsert(
            MemberSeriesReviews.seriesId,
            MemberSeriesReviews.memberId,
            onUpdate = { it[MemberSeriesReviews.qualityOptionId] = qualityOptionId },
        ) {
            it[MemberSeriesReviews.seriesId] = seriesId
            it[MemberSeriesReviews.memberId] = memberId
            it[MemberSeriesReviews.qualityOptionId] = qualityOptionId
        }
        findReview(seriesId, memberId)!!
    }

    override fun updateReviewSentiment(seriesId: Uuid, memberId: Uuid, sentimentOptionId: Uuid?): SeriesReviewRow = transaction {
        MemberSeriesReviews.upsert(
            MemberSeriesReviews.seriesId,
            MemberSeriesReviews.memberId,
            onUpdate = { it[MemberSeriesReviews.sentimentOptionId] = sentimentOptionId },
        ) {
            it[MemberSeriesReviews.seriesId] = seriesId
            it[MemberSeriesReviews.memberId] = memberId
            it[MemberSeriesReviews.sentimentOptionId] = sentimentOptionId
        }
        findReview(seriesId, memberId)!!
    }

    override fun findReview(seriesId: Uuid, memberId: Uuid): SeriesReviewRow? = transaction {
        MemberSeriesReviews
            .selectAll()
            .where { (MemberSeriesReviews.seriesId eq seriesId) and (MemberSeriesReviews.memberId eq memberId) }
            .map(::toReviewRow)
            .singleOrNull()
    }

    override fun listReviews(seriesId: Uuid): List<SeriesReviewRow> = transaction {
        MemberSeriesReviews
            .selectAll()
            .where { MemberSeriesReviews.seriesId eq seriesId }
            .map(::toReviewRow)
    }

    override fun reassignRatingOption(oldOptionId: Uuid, newOptionId: Uuid): Unit = transaction {
        MemberSeriesReviews.update({ MemberSeriesReviews.qualityOptionId eq oldOptionId }) {
            it[MemberSeriesReviews.qualityOptionId] = newOptionId
        }
        MemberSeriesReviews.update({ MemberSeriesReviews.sentimentOptionId eq oldOptionId }) {
            it[MemberSeriesReviews.sentimentOptionId] = newOptionId
        }
    }

    /** Creates the global catalog row for [imdbId] if no club has picked it yet, else overwrites it with
     * [metadata] -- harmless, since every pick's refresh fetches the same canonical TMDB response. */
    private fun findOrCreateSeries(imdbId: String, metadata: TmdbSeriesMetadata, mediaItemId: Uuid?): Uuid {
        val existing = Series.selectAll().where { Series.imdbId eq imdbId }.map { it[Series.id].value }.singleOrNull()
        if (existing != null) {
            Series.update({ Series.id eq existing }) { it.applyTmdbMetadata(metadata, mediaItemId) }
            return existing
        }
        return Series.insert {
            it[Series.imdbId] = imdbId
            it[Series.createdAt] = Clock.System.now()
            it.applyTmdbMetadata(metadata, mediaItemId)
        }[Series.id].value
    }

    private fun joined() = ClubSeries.innerJoin(Series).leftJoin(People).leftJoin(MediaItems)

    private fun toRow(row: ResultRow) = SeriesRow(
        id = row[ClubSeries.id].value,
        globalSeriesId = row[Series.id].value,
        clubId = row[ClubSeries.clubId].value,
        chosenById = row[ClubSeries.chosenById].value,
        imdbId = row[Series.imdbId],
        tmdbId = row[Series.tmdbId],
        originalTitle = row[Series.originalTitle],
        originalLanguage = row[Series.originalLanguage],
        translations = row[Series.translations],
        customTitle = row[ClubSeries.customTitle],
        displayTitlePreference = row[ClubSeries.displayTitlePreference],
        displayLanguageCode = row[ClubSeries.displayLanguageCode],
        year = row[Series.year],
        genre = row[Series.genre],
        originCountry = row[Series.originCountry],
        productionCountries = row[Series.productionCountries],
        imdbRating = row[Series.imdbRating],
        creator = row.getOrNull(People.name),
        posterS3Key = row[Series.posterS3Key],
        posterUrl = row.getOrNull(MediaItems.posterUrl),
        status = row[Series.status],
        metadataFetchedAt = row[Series.metadataFetchedAt],
        mediaItemId = row[Series.mediaItemId]?.value,
        createdAt = row[ClubSeries.createdAt],
    )

    private fun toReviewRow(row: ResultRow) = SeriesReviewRow(
        seriesId = row[MemberSeriesReviews.seriesId].value,
        memberId = row[MemberSeriesReviews.memberId].value,
        qualityOptionId = row[MemberSeriesReviews.qualityOptionId]?.value,
        sentimentOptionId = row[MemberSeriesReviews.sentimentOptionId]?.value,
        comment = row[MemberSeriesReviews.comment],
    )
}

/** Shared by [ExposedSeriesRepository.findOrCreateSeries] and [ExposedSeriesRepository.updateTmdbMetadata] --
 * `InsertStatement`/`UpdateStatement` both extend `UpdateBuilder`, so one function covers either. */
private fun UpdateBuilder<*>.applyTmdbMetadata(metadata: TmdbSeriesMetadata, mediaItemId: Uuid?) {
    this[Series.tmdbId] = metadata.tmdbId
    this[Series.originalTitle] = metadata.originalTitle
    this[Series.originalLanguage] = metadata.originalLanguage
    this[Series.translations] = metadata.translations
    this[Series.year] = metadata.year
    this[Series.releaseDate] = metadata.releaseDate
    this[Series.genre] = metadata.genre
    this[Series.originCountry] = metadata.originCountry
    this[Series.productionCountries] = metadata.productionCountries
    this[Series.imdbRating] = metadata.imdbRating
    this[Series.creatorPersonId] = metadata.creatorPersonId
    this[Series.status] = metadata.status
    this[Series.metadataFetchedAt] = metadata.metadataFetchedAt
    this[Series.mediaItemId] = mediaItemId
}
