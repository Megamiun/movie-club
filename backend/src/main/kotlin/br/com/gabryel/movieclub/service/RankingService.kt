package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.MovieRepository
import br.com.gabryel.movieclub.db.repositories.PersonalRankRepository
import br.com.gabryel.movieclub.db.repositories.RatingScaleRepository
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.RatingOptionRow
import br.com.gabryel.movieclub.exception.NotFoundException
import kotlin.uuid.Uuid

data class RankedMovie(val movie: MovieRow, val review: MovieReviewRow, val position: Int? = null)

class RankingService(
    private val personalRankRepository: PersonalRankRepository,
    private val movieRepository: MovieRepository,
    private val meetingRepository: MeetingRepository,
    private val ratingScaleRepository: RatingScaleRepository,
    private val clubService: ClubService,
) {
    fun listMovies(clubId: Uuid, memberId: Uuid, viewerMemberId: Uuid? = null): List<RankedMovie> {
        val scope = clubService.readScope(clubId, viewerMemberId)
        if (!scope.canSeeRatingsOf(memberId)) return emptyList()
        return rankedMovies(clubId, memberId)
    }

    /** The same ranking, among [picks] only, for a caller that has already loaded them and checked who is asking. */
    fun rankPicks(
        clubId: Uuid,
        memberId: Uuid,
        picks: List<MeetingMoviePick>,
        scales: List<RatingScaleWithOptions>,
    ): List<RankedMovie> = rank(clubId, memberId, picks.map { it.movie }, picks.flatMap { it.reviews }, scales.map { it.options })

    fun moveMovie(clubId: Uuid, actingMemberId: Uuid, movieId: Uuid, targetPosition: Int) {
        clubService.requireMembership(clubId, actingMemberId)
        val rated = rankedMovies(clubId, actingMemberId)
        if (rated.none { it.movie.globalMovieId == movieId }) throw NotFoundException("Movie is not rated by you in this club")

        val order = rated.filter { it.position != null }.map { it.movie.globalMovieId }.toMutableList()
        order.remove(movieId)
        order.add(targetPosition.coerceIn(0, order.size), movieId)
        personalRankRepository.saveMovieRanks(clubId, actingMemberId, order.withIndex().associate { it.value to it.index })
    }

    private fun rankedMovies(clubId: Uuid, memberId: Uuid): List<RankedMovie> {
        val picks = movieRepository.listByMeetings(meetingRepository.listByClub(clubId).map { it.id })
        val reviews = movieRepository.listReviewsByMovies(picks.map { it.globalMovieId }.distinct())
        val options = ratingScaleRepository.findScales(clubId).map { ratingScaleRepository.findOptions(it.id) }
        return rank(clubId, memberId, picks, reviews, options)
    }

    /** Manually ranked movies come first, in the member's order. Rated movies they have never placed follow, most
     * likely to rank high first, with no position. Unrated movies are left out, but keep their stored position so
     * they return to the same spot once rated again. */
    private fun rank(
        clubId: Uuid,
        memberId: Uuid,
        picks: List<MovieRow>,
        allReviews: List<MovieReviewRow>,
        optionsByScale: List<List<RatingOptionRow>>,
    ): List<RankedMovie> {
        val movies = picks.distinctBy { it.globalMovieId }
        val reviews = allReviews
            .filter { it.memberId == memberId && it.hasRating() }
            .associateBy { it.movieId }
        val stored = personalRankRepository.listMovieRanks(clubId, memberId).associate { it.movieId to it.position }

        val optionScores = optionsByScale.flatMap { options ->
            options.map { it.id to normalizedRank(it.position, options.size) }
        }.toMap()

        val manual = movies
            .filter { reviews.containsKey(it.globalMovieId) && stored.containsKey(it.globalMovieId) }
            .sortedBy { stored.getValue(it.globalMovieId) }
            .mapIndexed { index, movie -> RankedMovie(movie, reviews.getValue(movie.globalMovieId), index) }
        val unranked = movies
            .filter { reviews.containsKey(it.globalMovieId) && !stored.containsKey(it.globalMovieId) }
            .sortedWith(
                compareByDescending<MovieRow> { estimatedScore(reviews.getValue(it.globalMovieId), optionScores) }
                    .thenBy { it.originalTitle },
            )
            .map { RankedMovie(it, reviews.getValue(it.globalMovieId)) }
        return manual + unranked
    }

    /** Best option in a scale is 1, worst is 0. Multiplying the two ratings means a movie rated poorly on either
     * scale sinks; a missing rating counts as neutral. */
    private fun estimatedScore(review: MovieReviewRow, optionScores: Map<Uuid, Double>): Double {
        val quality = review.qualityOptionId?.let { optionScores[it] } ?: NEUTRAL_SCORE
        val sentiment = review.sentimentOptionId?.let { optionScores[it] } ?: NEUTRAL_SCORE
        return quality * sentiment
    }

    private fun normalizedRank(position: Int, optionCount: Int): Double =
        if (optionCount <= 1) 1.0 else 1.0 - position.toDouble() / (optionCount - 1)

    private companion object {
        const val NEUTRAL_SCORE = 0.5
    }
}
