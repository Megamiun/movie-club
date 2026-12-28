package br.com.gabryel.movieclub.service.wrapped

import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.RatingScaleType.SENTIMENT
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.service.MeetingMoviePick
import br.com.gabryel.movieclub.service.MeetingWithPicks
import br.com.gabryel.movieclub.service.RatingScaleWithOptions
import br.com.gabryel.movieclub.service.wrapped.PersonalityType.ALL_OR_NOTHING
import br.com.gabryel.movieclub.service.wrapped.PersonalityType.DIPLOMAT
import br.com.gabryel.movieclub.service.wrapped.PersonalityType.ENTHUSIAST
import br.com.gabryel.movieclub.service.wrapped.PersonalityType.FAIR_JUDGE
import br.com.gabryel.movieclub.service.wrapped.PersonalityType.HEAD_OVER_HEART
import br.com.gabryel.movieclub.service.wrapped.PersonalityType.SUPERFAN
import br.com.gabryel.movieclub.service.wrapped.PersonalityType.TOUGH_CROWD
import br.com.gabryel.movieclub.service.wrapped.PersonalityType.YES_OR_NO
import br.com.gabryel.movieclub.service.wrapped.RatingTier.HIGH
import br.com.gabryel.movieclub.service.wrapped.RatingTier.LOW
import br.com.gabryel.movieclub.service.wrapped.RatingTier.MIDDLE
import kotlinx.datetime.number
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.uuid.Uuid

private const val MIN_DIRECTOR_MOVIES = 2
private const val MIN_SIGNATURE_PICKS = 3
private const val MIN_GENRE_RATINGS = 5
private const val MIN_MOOD_MONTHS = 3
private const val MIN_SHARED_MOVIES = 5
private const val MIN_PERSONALITY_RATINGS = 10
private const val MAX_SPLITS = 5
private const val RANKING_SIZE = 5
private const val QUARTERS = 4
private const val NEUTRAL_SCORE = 0.5

/** Top marks on one scale and no worse than second best on the other, on six-option scales. */
private const val LOVED_SCORE = 0.9
private const val MIN_IMDB_GAP = 0.5

/** Two steps apart on a six-option scale. */
private const val NOTABLE_GAP = 0.4
private const val ROUNDING_TOLERANCE = 1e-9

/** Works out [memberId]'s year. A movie counts as watched once that member has rated it. [companionIds] are the club's
 * other members, [rankedGlobalIds] the member's own ranking, best first.
 * [placedGlobalIds] are the part of it they ordered by hand, without the estimated rest. */
class WrappedCalculator(
    private val memberId: Uuid,
    private val companionIds: List<Uuid>,
    private val scales: List<RatingScaleWithOptions>,
    private val yearMeetings: List<MeetingWithPicks>,
    private val earlierMeetings: List<MeetingWithPicks>,
    private val rankedGlobalIds: List<Uuid>,
    private val placedGlobalIds: List<Uuid>,
) {
    private val quality = RatingScores(scales.find { it.type == QUALITY })
    private val sentiment = RatingScores(scales.find { it.type == SENTIMENT })

    private val yearPicks = yearMeetings.sortedBy { it.date }.flatMap { it.movies }.distinctBy { it.movie.globalMovieId }
    private val watched = yearPicks.filter { it.reviewOf(memberId) != null }
    private val monthByPick = yearMeetings.flatMap { meeting -> meeting.movies.map { it.movie.id to meeting.date.month.number } }.toMap()
    private val earlierYearByPick = earlierMeetings.flatMap { meeting -> meeting.movies.map { it.movie.id to meeting.date.year } }.toMap()
    private val rankById = rankedGlobalIds.withIndex().associate { it.value to it.index }
    private val watchedBefore = earlierMeetings
        .flatMap { it.movies }
        .distinctBy { it.movie.globalMovieId }
        .filter { it.reviewOf(memberId) != null }

    fun calculate(): WrappedStats {
        val unrated = yearPicks.filter { it.reviewOf(memberId) == null }.map { it.movie.id }
        val totals = totals()
        val director = director()
        val splits = splits()
        val matches = perfectMatches()
        val placed = placedMovies()
        val history = history()
        val moods = moods()
        val era = era()
        val receivedScores = receivedScores()
        val hit = receivedScores.filter { it.second > NEUTRAL_SCORE }.maxWithOrNull(compareBy({ it.second }, { ownScore(it.first) }))
        val flop = receivedScores.filter { it.second < NEUTRAL_SCORE }.minWithOrNull(compareBy({ it.second }, { -ownScore(it.first) }))

        val earlierIds = director?.earlierMovieIds.orEmpty() +
            history.flatMap { it.perfectMatchIds + listOfNotNull(it.topMovieId, it.bottomMovieId, it.widestSplit?.movieId) }

        return WrappedStats(
            movies = earlierMeetings.flatMap { it.movies }.map { it.movie }.filter { it.id in earlierIds } + yearPicks.map { it.movie },
            unratedMovieIds = unrated,
            totals = totals,
            ratingHabits = ratingHabits(),
            moods = moods,
            era = era,
            passport = passport(),
            director = director,
            taste = taste(),
            headVsHeartMovieId = headVsHeart(),
            championedMovieId = championed(),
            dismissedMovieId = dismissed(),
            hitMovieId = hit?.first?.movie?.id,
            flopMovieId = flop?.first?.movie?.id,
            companions = companions(),
            splits = splits,
            perfectMatchIds = matches,
            personality = personality(),
            placedMovieIds = placed,
            topMovieIds = placed.take(minOf(RANKING_SIZE, (placed.size + 1) / 2)),
            bottomMovieIds = bottomOf(placed),
            watched = watched.map { WrappedStats.WatchedMovie(it.movie.id, monthByPick.getValue(it.movie.id), it.reviewOf(memberId)!!) },
            history = history,
        )
    }

    private fun history(): List<WrappedStats.YearSummary> = earlierMeetings
        .groupBy { it.date.year }
        .toSortedMap()
        .mapNotNull { (year, meetings) ->
            WrappedCalculator(
                memberId,
                companionIds,
                scales,
                meetings,
                earlierMeetings.filter { it.date.year < year },
                rankedGlobalIds,
                placedGlobalIds,
            ).summarize(year)
        }

    private fun summarize(year: Int): WrappedStats.YearSummary? {
        if (watched.isEmpty()) return null
        val habits = ratingHabits()
        val taste = taste()
        val director = director()
        val placed = placedMovies()
        return WrappedStats.YearSummary(
            year = year,
            movieCount = watched.size,
            runtimeMinutes = watched.sumOf { it.movie.runtimeMinutes ?: 0 },
            quality = habits.quality,
            sentiment = habits.sentiment,
            averagePickYear = era()?.averageYear,
            signatureGenre = (taste?.signatureGenre ?: taste?.genres?.firstOrNull())?.label,
            countries = passport()?.countries.orEmpty(),
            directorName = director?.name,
            directorMovieCount = director?.movieIds?.size,
            widestSplit = splits().firstOrNull(),
            perfectMatchIds = perfectMatches(),
            topMovieId = placed.firstOrNull(),
            bottomMovieId = bottomOf(placed).firstOrNull(),
        )
    }

    private fun totals(): WrappedStats.Totals {
        val busiest = watched
            .groupingBy { monthByPick.getValue(it.movie.id) }
            .eachCount()
            .maxWithOrNull(compareBy({ it.value }, { -it.key }))
        val previousYear = yearMeetings.firstOrNull()?.date?.year?.minus(1)
        val timed = watched.map { it.movie }.filter { it.runtimeMinutes != null }
        val previousCount = watchedBefore.count { earlierYearByPick[it.movie.id] == previousYear }

        return WrappedStats.Totals(
            movieCount = watched.size,
            runtimeMinutes = watched.sumOf { it.movie.runtimeMinutes ?: 0 },
            previousMovieCount = previousCount.takeIf { it > 0 },
            longestMovieId = timed.maxByOrNull { it.runtimeMinutes!! }?.id,
            shortestMovieId = timed.minByOrNull { it.runtimeMinutes!! }?.id,
            busiestMonth = busiest?.key,
            busiestMonthCount = busiest?.value,
        )
    }

    private fun ratingHabits(): WrappedStats.RatingHabits {
        val reviews = watched.map { it.reviewOf(memberId)!! }
        val qualityCounts = reviews.groupingBy { it.qualityOptionId }.eachCount()
        val sentimentCounts = reviews.groupingBy { it.sentimentOptionId }.eachCount()
        return WrappedStats.RatingHabits(
            quality = quality.optionIds.map { WrappedStats.OptionCount(it, qualityCounts[it] ?: 0) },
            sentiment = sentiment.optionIds.map { WrappedStats.OptionCount(it, sentimentCounts[it] ?: 0) },
        )
    }

    private fun moods(): WrappedStats.Moods? {
        val months = watched
            .groupBy { monthByPick.getValue(it.movie.id) }
            .map { (month, picks) -> WrappedStats.MonthMood(month, picks.size, averageScore(picks)) }
            .sortedBy { it.month }
        if (months.size < MIN_MOOD_MONTHS) return null
        return WrappedStats.Moods(months, longestLikedStreak().map { it.movie.id })
    }

    private fun longestLikedStreak(): List<MeetingMoviePick> {
        var longest = emptyList<MeetingMoviePick>()
        var current = emptyList<MeetingMoviePick>()
        for (pick in watched) {
            current = if (pick.sentimentTierOf(memberId) == HIGH) current + pick else emptyList()
            if (current.size > longest.size) longest = current
        }
        return longest
    }

    private fun era(): WrappedStats.Era? {
        val dated = watched.map { it.movie }.filter { it.chosenById == memberId && it.year != null }.sortedBy { it.year }
        if (dated.isEmpty()) return null
        return WrappedStats.Era(
            averageYear = dated.map { it.year!! }.average().roundToInt(),
            decades = countLabels(dated) { listOf("${it.year!! / 10 * 10}") }.sortedBy { it.label },
            milestoneIds = eraMilestones(dated).map { it.id },
        )
    }

    /** [dated] runs from oldest to newest. The stops between those two only stand for a release year, so each shows the
     * member's highest-ranked pick from it. */
    private fun eraMilestones(dated: List<MovieRow>): List<MovieRow> {
        val marks = (0..QUARTERS).map { dated[(dated.lastIndex * it / QUARTERS.toDouble()).roundToInt()] }.distinct()
        if (marks.size <= 2) return marks

        val byRank = dated.sortedBy { rankById[it.globalMovieId] ?: Int.MAX_VALUE }
        val shown = mutableSetOf(marks.first(), marks.last())
        val middle = marks.drop(1).dropLast(1).map { mark ->
            byRank.first { it.year == mark.year && it !in shown }.also { shown += it }
        }
        return listOf(marks.first()) + middle + marks.last()
    }

    private val averageImdb = watched.mapNotNull { it.movie.imdbRating?.toDouble() }.averageOrZero()

    /** The lowest-rated movie on IMDb that this member loved, if it sits clearly below their year's average there. */
    private fun championed(): Uuid? = watched
        .filter { ownScore(it) >= LOVED_SCORE - ROUNDING_TOLERANCE }
        .filter { it.movie.imdbRating != null && it.movie.imdbRating.toDouble() <= averageImdb - MIN_IMDB_GAP }
        .minByOrNull { it.movie.imdbRating!! }
        ?.movie?.id

    /** The movie this member liked least among those IMDb rates above their year's average. */
    private fun dismissed(): Uuid? = watched
        .filter { it.movie.imdbRating != null && it.movie.imdbRating.toDouble() >= averageImdb }
        .filter { ownScore(it) < NEUTRAL_SCORE }
        .minWithOrNull(compareBy({ ownScore(it) }, { it.movie.imdbRating!!.negate() }))
        ?.movie?.id

    /** How the rest of the club scored each movie this member picked. */
    private fun receivedScores(): List<Pair<MeetingMoviePick, Double>> = watched
        .filter { it.movie.chosenById == memberId }
        .mapNotNull { pick ->
            val scores = companionIds.mapNotNull { pick.reviewOf(it) }.map { scoreOf(it) }
            if (scores.isEmpty()) null else pick to scores.average()
        }

    private fun passport(): WrappedStats.Passport? {
        val countries = countLabels(watched.map { it.movie }) { it.originCountry }
        if (countries.isEmpty()) return null
        val seenBefore = watchedBefore.flatMap { it.movie.originCountry.orEmpty() }.toSet()
        val new = if (seenBefore.isEmpty()) emptyList() else countries.map { it.label }.filter { it !in seenBefore }
        return WrappedStats.Passport(countries, new)
    }

    private fun director(): WrappedStats.Director? {
        val (name, picks) = watched
            .groupBy { it.movie.director }
            .entries
            .filter { it.key != null && it.value.size >= MIN_DIRECTOR_MOVIES }
            .maxWithOrNull(compareBy({ it.value.size }, { averageScore(it.value) }))
            ?: return null
        val earlier = watchedBefore.filter { it.movie.director == name }
        return WrappedStats.Director(name!!, bestFirst(picks), bestFirst(earlier))
    }

    /** In the order of the member's own ranking. */
    private fun bestFirst(picks: List<MeetingMoviePick>): List<Uuid> =
        picks.sortedBy { rankById[it.movie.globalMovieId] ?: Int.MAX_VALUE }.map { it.movie.id }

    private fun averageScore(picks: List<MeetingMoviePick>): Double = picks.map { ownScore(it) }.average()

    private fun ownScore(pick: MeetingMoviePick): Double = scoreOf(pick.reviewOf(memberId)!!)

    private fun scoreOf(review: MovieReviewRow): Double =
        listOfNotNull(quality.score(review.qualityOptionId), sentiment.score(review.sentimentOptionId)).averageOrZero()

    private fun taste(): WrappedStats.Taste? {
        val (own, others) = watched.map { it.movie }.partition { it.chosenById == memberId }
        if (own.isEmpty()) return null
        val ownGenres = countLabels(own) { it.genre }
        val otherShares = countLabels(others) { it.genre }.associate { it.label to it.count.toDouble() / others.size }
        val signature = ownGenres
            .filter { it.count >= MIN_SIGNATURE_PICKS }
            .maxByOrNull { it.count.toDouble() / own.size - (otherShares[it.label] ?: 0.0) }
        val rankedGenres = watched
            .flatMap { pick -> pick.movie.genre.orEmpty().distinct().map { it to ownScore(pick) } }
            .groupBy({ it.first }) { it.second }
            .filterValues { it.size >= MIN_GENRE_RATINGS }
            .mapValues { it.value.average() }
            .entries
            .sortedByDescending { it.value }
            .map { it.key }
        return WrappedStats.Taste(
            pickCount = own.size,
            genres = ownGenres.map { withLean(it) },
            signatureGenre = signature?.let { withLean(it) },
            lovedGenre = rankedGenres.firstOrNull(),
            leastLovedGenre = rankedGenres.lastOrNull().takeIf { rankedGenres.size > 1 },
        )
    }

    private fun withLean(genre: WrappedStats.LabelCount): WrappedStats.GenreCount {
        val picksByMember = watched.groupingBy { it.movie.chosenById }.eachCount()
        val genrePicks = watched.filter { genre.label in it.movie.genre.orEmpty() }
        val (leaningId, lean) = genrePicks
            .groupingBy { it.movie.chosenById }
            .eachCount()
            .mapValues { (id, count) ->
                val expected = picksByMember.getValue(id).shareOf(watched)
                if (expected == 1.0) 1.0 else ((count.shareOf(genrePicks) - expected) / (1 - expected)).coerceAtLeast(0.0)
            }
            .maxBy { it.value }
        return WrappedStats.GenreCount(genre.label, genre.count, leaningId, lean)
    }

    private fun headVsHeart(): Uuid? = watched
        .mapNotNull { pick -> headHeartGap(pick.reviewOf(memberId)!!)?.let { gap -> pick.movie.id to abs(gap) } }
        .filter { it.second.isNotable() }
        .maxByOrNull { it.second }
        ?.first

    private fun headHeartGap(review: MovieReviewRow): Double? {
        val head = quality.score(review.qualityOptionId) ?: return null
        val heart = sentiment.score(review.sentimentOptionId) ?: return null
        return head - heart
    }

    private fun companions(): List<WrappedStats.Companion> = companionIds.mapNotNull { companionId ->
        val shared = watched.filter { it.reviewOf(companionId) != null }
        val gaps = shared.mapNotNull { gapBetween(it.reviewOf(memberId)!!, it.reviewOf(companionId)!!) }
        if (gaps.size < MIN_SHARED_MOVIES) return@mapNotNull null

        val received = yearPicks.filter { it.movie.chosenById == memberId }.mapNotNull { it.sentimentTierOf(companionId) }
        val given = yearPicks.filter { it.movie.chosenById == companionId }.mapNotNull { it.sentimentTierOf(memberId) }
        WrappedStats.Companion(
            memberId = companionId,
            closeness = 1 - gaps.average(),
            ownPicksRated = received.size,
            ownPicksLiked = received.count { it == HIGH },
            theirPicksRated = given.size,
            theirPicksLiked = given.count { it == HIGH },
        )
    }.sortedByDescending { it.closeness }

    /** Widest disagreements first. Ties go to the member's own picks, so both sides of one split open on different movies.
     * Everybody's widest pick has a place, before a second one by the same person. */
    private fun splits(): List<WrappedStats.Split> {
        val ranked = watched
            .mapNotNull { pick -> widestSplitOf(pick)?.let { (split, gap) -> Triple(split, gap, pick.movie.chosenById) } }
            .filter { (_, gap) -> gap.isNotable() }
            .sortedWith(
                compareByDescending<Triple<WrappedStats.Split, Double, Uuid?>> { it.second }
                    .thenByDescending { it.third == memberId },
            )
        val kept = (ranked.distinctBy { it.third } + ranked).distinct().take(MAX_SPLITS).toSet()
        return ranked.filter { it in kept }.map { it.first }
    }

    private fun widestSplitOf(pick: MeetingMoviePick): Pair<WrappedStats.Split, Double>? {
        val own = pick.reviewOf(memberId)!!
        return companionIds
            .mapNotNull { id -> pick.reviewOf(id) }
            .mapNotNull { theirs -> gapBetween(own, theirs)?.let { gap -> theirs to gap } }
            .maxByOrNull { it.second }
            ?.let { (theirs, gap) -> WrappedStats.Split(pick.movie.id, theirs.memberId, own, theirs) to gap }
    }

    /** 0 for identical ratings, 1 for opposite ends. Only scales both members used count. */
    private fun gapBetween(a: MovieReviewRow, b: MovieReviewRow): Double? {
        val gaps = listOfNotNull(
            gap(quality.score(a.qualityOptionId), quality.score(b.qualityOptionId)),
            gap(sentiment.score(a.sentimentOptionId), sentiment.score(b.sentimentOptionId)),
        )
        // Rounded so that equal gaps really tie, whichever option pair they came from.
        return if (gaps.isEmpty()) null else (gaps.average() * 1000).roundToInt() / 1000.0
    }

    private fun gap(a: Double?, b: Double?): Double? = if (a == null || b == null) null else abs(a - b)

    private fun perfectMatches(): List<Uuid> = watched
        .filter { pick ->
            val reviews = (companionIds + memberId).mapNotNull { pick.reviewOf(it) }
            reviews.size >= 2 && reviews.all { quality.isBest(it.qualityOptionId) && sentiment.isBest(it.sentimentOptionId) }
        }
        .map { it.movie.id }

    /** The first type that fits wins. An extreme is the best or the worst option of either scale. */
    private fun personality(): WrappedStats.Personality? {
        val reviews = watched.map { it.reviewOf(memberId)!! }
        val tiers = reviews.mapNotNull { sentiment.tier(it.sentimentOptionId) }
        if (tiers.size < MIN_PERSONALITY_RATINGS) return null
        val high = tiers.count { it == HIGH }
        val middle = tiers.count { it == MIDDLE }
        val low = tiers.count { it == LOW }

        val takesSides = sentiment.hasMiddleTier && middle.shareOf(tiers) <= 0.03 && low.shareOf(tiers) >= 0.15
        val lovedShare = reviews.count { sentiment.isBest(it.sentimentOptionId) }.shareOf(tiers)
        val extremeShare = reviews
            .count { quality.isExtreme(it.qualityOptionId) || sentiment.isExtreme(it.sentimentOptionId) }
            .shareOf(reviews)
        val tornShare = reviews.count { headHeartGap(it)?.let { gap -> abs(gap).isNotable() } ?: false }.shareOf(reviews)
        val type = when {
            takesSides && extremeShare >= 0.5 -> ALL_OR_NOTHING
            takesSides -> YES_OR_NO
            high.shareOf(tiers) >= 0.9 && lovedShare >= 0.25 -> SUPERFAN
            high.shareOf(tiers) >= 0.85 -> ENTHUSIAST
            high.shareOf(tiers) <= 0.45 -> TOUGH_CROWD
            tornShare >= 0.2 -> HEAD_OVER_HEART
            extremeShare <= 0.15 -> DIPLOMAT
            else -> FAIR_JUDGE
        }
        return WrappedStats.Personality(type, high, middle, low)
    }

    /** With too few placed for a full top and bottom, each gets half, and the top gets the odd one. */
    private fun bottomOf(placed: List<Uuid>): List<Uuid> =
        placed.takeLast(minOf(RANKING_SIZE, placed.size / 2)).reversed()

    private fun placedMovies(): List<Uuid> {
        val pickByGlobalId = watched.associate { it.movie.globalMovieId to it.movie.id }
        return placedGlobalIds.mapNotNull { pickByGlobalId[it] }
    }

    private fun countLabels(movies: List<MovieRow>, values: (MovieRow) -> List<String>?): List<WrappedStats.LabelCount> = movies
        .flatMap { values(it).orEmpty().distinct() }
        .groupingBy { it }
        .eachCount()
        .map { (label, count) -> WrappedStats.LabelCount(label, count) }
        .sortedWith(compareByDescending<WrappedStats.LabelCount> { it.count }.thenBy { it.label })

    private fun MeetingMoviePick.reviewOf(id: Uuid): MovieReviewRow? = reviews.find { it.memberId == id && it.hasRating() }

    private fun MeetingMoviePick.sentimentTierOf(id: Uuid): RatingTier? = sentiment.tier(reviewOf(id)?.sentimentOptionId)

    private fun Double.isNotable(): Boolean = this >= NOTABLE_GAP - ROUNDING_TOLERANCE

    private fun Int.shareOf(all: List<*>): Double = toDouble() / all.size

    private fun List<Double>.averageOrZero(): Double = if (isEmpty()) 0.0 else average()
}
