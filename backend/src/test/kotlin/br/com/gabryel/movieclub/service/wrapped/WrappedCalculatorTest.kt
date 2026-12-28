package br.com.gabryel.movieclub.service.wrapped

import br.com.gabryel.movieclub.db.DisplayTitlePreference.ORIGINAL
import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY
import br.com.gabryel.movieclub.db.RatingScaleType.SENTIMENT
import br.com.gabryel.movieclub.db.repositories.dto.MovieReviewRow
import br.com.gabryel.movieclub.db.repositories.dto.MovieRow
import br.com.gabryel.movieclub.db.repositories.dto.RatingOptionRow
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
import kotlinx.datetime.LocalDate
import java.math.BigDecimal
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.uuid.Uuid

class WrappedCalculatorTest {
    private val me = Uuid.random()
    private val friend = Uuid.random()
    private val stranger = Uuid.random()

    private val quality = options(6)
    private val sentiment = options(6)
    private val scales = listOf(
        RatingScaleWithOptions(Uuid.random(), QUALITY, quality),
        RatingScaleWithOptions(Uuid.random(), SENTIMENT, sentiment),
    )

    @Test
    fun `an empty year has no optional sections`() {
        val stats = calculate(emptyList())

        assertEquals(0, stats.totals.movieCount)
        assertNull(stats.passport)
        assertNull(stats.director)
        assertNull(stats.taste)
        assertNull(stats.moods)
        assertNull(stats.era)
        assertNull(stats.personality)
        assertEquals(emptyList(), stats.companions)
        assertEquals(emptyList(), stats.splits)
    }

    @Test
    fun `only movies the member rated count as watched, the rest are listed as unrated`() {
        val rated = movie(runtime = 100)
        val ratedByFriendOnly = movie(runtime = 300)

        val stats = calculate(listOf(pick(rated, me to (0 to 0)), pick(ratedByFriendOnly, friend to (0 to 0))))

        assertEquals(1, stats.totals.movieCount)
        assertEquals(100, stats.totals.runtimeMinutes)
        assertEquals(listOf(ratedByFriendOnly.id), stats.unratedMovieIds)
    }

    @Test
    fun `a movie picked twice in the year counts once`() {
        val first = movie(runtime = 100)
        val again = first.copy(id = Uuid.random())

        assertEquals(1, calculate(listOf(pick(first, me to (0 to 0)), pick(again, me to (0 to 0)))).totals.movieCount)
    }

    @Test
    fun `the previous year's count ignores older years`() {
        val stats = calculator(
            year = listOf(meeting(LocalDate(2026, 1, 3), pick(movie(), me to (0 to 0)))),
            earlier = listOf(
                meeting(LocalDate(2025, 1, 3), pick(movie(), me to (0 to 0))),
                meeting(LocalDate(2024, 1, 3), pick(movie(), me to (0 to 0))),
            ),
        ).calculate()

        assertEquals(1, stats.totals.previousMovieCount)
    }

    @Test
    fun `countries are new only when there is an earlier year to compare with`() {
        val year = listOf(meeting(LocalDate(2026, 1, 3), pick(movie(countries = listOf("CL", "US")), me to (0 to 0))))
        val earlier = listOf(meeting(LocalDate(2025, 1, 3), pick(movie(countries = listOf("US")), me to (0 to 0))))

        assertEquals(listOf("CL"), calculator(year, earlier).calculate().passport!!.newCountries)
        assertEquals(emptyList(), calculator(year).calculate().passport!!.newCountries)
    }

    @Test
    fun `the signature genre is the one picked more than the rest of the club, not the most common one`() {
        val mine = List(4) { movie(genres = listOf("Drama", "Horror")) } + movie(genres = listOf("Drama"))
        val theirs = List(5) { movie(chosenBy = friend, genres = listOf("Drama")) }

        val taste = calculate((mine + theirs).map { pick(it, me to (0 to 0)) }).taste!!

        assertEquals("Drama", taste.genres.first().label)
        assertEquals("Horror", taste.signatureGenre?.label)
        assertEquals(5, taste.pickCount)
    }

    @Test
    fun `a genre leans to whoever picks more than their share of it`() {
        val mine = List(3) { movie(genres = listOf("Drama", "Fantasy")) } + movie(genres = listOf("Horror"))
        val theirs = List(3) { movie(chosenBy = friend, genres = listOf("Drama")) } +
            List(9) { movie(chosenBy = friend, genres = listOf("Fantasy", "Horror")) }

        val genres = calculate((mine + theirs).map { pick(it, me to (0 to 0)) }).taste!!.genres.associateBy { it.label }

        assertEquals(me, genres.getValue("Drama").leaningMemberId)
        assertEquals(1.0 / 3, genres.getValue("Drama").lean, 1e-9)
        assertEquals(0.0, genres.getValue("Fantasy").lean, 1e-9)
        assertEquals(friend, genres.getValue("Horror").leaningMemberId)
        assertEquals(0.6, genres.getValue("Horror").lean, 1e-9)
    }

    @Test
    fun `every genre is fully the member's own when nobody else picked anything`() {
        val taste = calculate(listOf(pick(movie(genres = listOf("Drama")), me to (0 to 0)))).taste!!

        assertEquals(me, taste.genres.single().leaningMemberId)
        assertEquals(1.0, taste.genres.single().lean)
    }

    @Test
    fun `head versus heart picks the widest gap between the member's own two ratings`() {
        val torn = movie()
        val stats = calculate(listOf(pick(movie(), me to (0 to 1)), pick(torn, me to (0 to 4)), pick(movie(), me to (2 to 4))))

        assertEquals(torn.id, stats.headVsHeartMovieId)
    }

    @Test
    fun `head versus heart is left out when ratings barely differ or one is missing`() {
        assertNull(calculate(listOf(pick(movie(), me to (0 to 1)), pick(movie(), me to (0 to null)))).headVsHeartMovieId)
    }

    @Test
    fun `tied splits put the member's own pick first, so each side opens on a different movie`() {
        val mine = movie(chosenBy = me)
        val theirs = movie(chosenBy = friend)
        val picks = listOf(
            pick(theirs, me to (0 to 0), friend to (4 to 4)),
            pick(mine, me to (0 to 0), friend to (4 to 4)),
        )

        assertEquals(listOf(mine.id, theirs.id), calculate(picks).splits.map { it.movieId })
        assertEquals(listOf(theirs.id, mine.id), calculate(picks, member = friend, companions = listOf(me)).splits.map { it.movieId })
    }

    @Test
    fun `everybody's widest split is listed, even behind five wider ones by somebody else`() {
        val mine = List(6) { pick(movie(chosenBy = me), me to (0 to 0), friend to (5 to 5)) }
        val theirs = movie(chosenBy = friend)

        val splits = calculate(mine + pick(theirs, me to (0 to 0), friend to (3 to 3))).splits.map { it.movieId }

        assertEquals(mine.take(4).map { it.movie.id } + theirs.id, splits)
    }

    @Test
    fun `a split in a larger club names the companion furthest from the member`() {
        val stats = calculate(
            listOf(pick(movie(), me to (0 to 0), friend to (1 to 1), stranger to (5 to 5))),
            companions = listOf(friend, stranger),
        )

        assertEquals(stranger, stats.splits.single().companionId)
    }

    @Test
    fun `companions are ordered by closeness and need enough shared movies`() {
        val picks = List(5) { pick(movie(), me to (0 to 0), friend to (3 to 3), stranger to (1 to 1)) }

        assertEquals(listOf(stranger, friend), calculate(picks, companions = listOf(friend, stranger)).companions.map { it.memberId })
        assertEquals(emptyList(), calculate(picks.take(4), companions = listOf(friend)).companions)
    }

    @Test
    fun `companions count how each side's picks landed`() {
        val mine = List(3) { pick(movie(chosenBy = me), me to (0 to 0), friend to (0 to if (it == 0) 5 else 1)) }
        val theirs = List(2) { pick(movie(chosenBy = friend), me to (0 to 4), friend to (0 to 0)) }

        val companion = calculate(mine + theirs).companions.single()

        assertEquals(2 to 3, companion.ownPicksLiked to companion.ownPicksRated)
        assertEquals(0 to 2, companion.theirPicksLiked to companion.theirPicksRated)
    }

    @Test
    fun `a perfect match needs top marks on both scales from at least two members`() {
        val match = movie()
        val stats = calculate(
            listOf(
                pick(match, me to (0 to 0), friend to (0 to 0)),
                pick(movie(), me to (0 to 0)),
                pick(movie(), me to (0 to 0), friend to (0 to 1)),
            ),
        )

        assertEquals(listOf(match.id), stats.perfectMatchIds)
    }

    @Test
    fun `reviews by former members are ignored`() {
        val stats = calculate(listOf(pick(movie(), me to (0 to 0), stranger to (5 to 5))))

        assertEquals(emptyList(), stats.splits)
        assertEquals(emptyList(), stats.perfectMatchIds)
    }

    @Test
    fun `somebody who always takes a side needs extremes on half of the movies to be all or nothing`() {
        assertEquals(ALL_OR_NOTHING, personalityOf(8 to (0 to 0), 4 to (1 to 4)))
        assertEquals(ALL_OR_NOTHING, personalityOf(6 to (1 to 0), 2 to (1 to 1), 4 to (2 to 4)))
        assertEquals(YES_OR_NO, personalityOf(5 to (1 to 0), 3 to (1 to 1), 4 to (2 to 4)))
    }

    @Test
    fun `a superfan likes nearly everything and loves a quarter of it`() {
        assertEquals(SUPERFAN, personalityOf(3 to (1 to 0), 9 to (1 to 1)))
        assertEquals(ENTHUSIAST, personalityOf(2 to (1 to 0), 10 to (1 to 1)))
        assertEquals(ENTHUSIAST, personalityOf(8 to (1 to 0), 6 to (1 to 1), 2 to (2 to 2)))
    }

    @Test
    fun `without a stronger trait, staying away from the extremes makes a diplomat`() {
        assertEquals(DIPLOMAT, personalityOf(7 to (1 to 1), 4 to (2 to 2), 1 to (0 to 1)))
        assertEquals(FAIR_JUDGE, personalityOf(6 to (1 to 1), 4 to (2 to 2), 2 to (0 to 1)))
    }

    @Test
    fun `harsh and torn members keep their own types`() {
        assertEquals(TOUGH_CROWD, personalityOf(5 to (1 to 1), 7 to (3 to 3)))
        assertEquals(HEAD_OVER_HEART, personalityOf(8 to (1 to 1), 4 to (0 to 2)))
    }

    @Test
    fun `too few reactions make no type`() {
        assertNull(personalityOf(9 to (0 to 0)))
    }

    @Test
    fun `rating habits list every option, including unused ones`() {
        val habits = calculate(listOf(pick(movie(), me to (1 to null)), pick(movie(), me to (1 to 0)))).ratingHabits

        assertEquals(listOf(0, 2, 0, 0, 0, 0), habits.quality.map { it.count })
        assertEquals(listOf(1, 0, 0, 0, 0, 0), habits.sentiment.map { it.count })
    }

    @Test
    fun `moods average each month and find the longest run of liked movies`() {
        val firstLiked = movie()
        val lastLiked = movie()
        val stats = calculator(
            listOf(
                meeting(LocalDate(2026, 3, 1), pick(lastLiked, me to (0 to 1))),
                meeting(LocalDate(2026, 1, 1), pick(movie(), me to (5 to 5))),
                meeting(LocalDate(2026, 2, 1), pick(firstLiked, me to (0 to 0))),
                meeting(LocalDate(2026, 4, 1), pick(movie(), me to (0 to 3))),
            ),
        ).calculate()

        val moods = stats.moods!!
        assertEquals(listOf(1, 2, 3, 4), moods.months.map { it.month })
        assertEquals(0.0, moods.months.first().averageScore)
        assertEquals(listOf(firstLiked.id, lastLiked.id), moods.streakMovieIds)
    }

    @Test
    fun `the longest and shortest movies ignore unknown runtimes`() {
        val short = movie(runtime = 51)
        val long = movie(runtime = 200)

        val totals = calculate(listOf(movie(), short, long).map { pick(it, me to (0 to 0)) }).totals

        assertEquals(short.id to long.id, totals.shortestMovieId to totals.longestMovieId)
    }

    @Test
    fun `the watched list follows the order the movies were watched in`() {
        val (march, january, february) = List(3) { movie() }
        val meetings = listOf(3 to march, 1 to january, 2 to february).map { (month, movie) ->
            meeting(LocalDate(2026, month, 1), pick(movie, me to (0 to 0)))
        }

        assertEquals(listOf(january, february, march).map { it.id }, calculator(meetings).calculate().watched.map { it.movieId })
    }

    @Test
    fun `the era covers only the member's own picks`() {
        val oldest = movie(year = 1960)
        val newest = movie(year = 2020)
        val era = calculate(listOf(oldest, newest, movie(chosenBy = friend, year = 1920)).map { pick(it, me to (0 to 0)) }).era!!

        assertEquals(1990, era.averageYear)
        assertEquals(listOf(oldest.id, newest.id), era.milestoneIds)
        assertEquals(listOf("1960", "2020"), era.decades.map { it.label })
    }

    @Test
    fun `era milestones split the picks into quarters`() {
        val movies = (0..8).map { movie(year = 1980 + it) }

        val era = calculate(movies.shuffled().map { pick(it, me to (0 to 0)) }).era!!

        assertEquals(listOf(0, 2, 4, 6, 8).map { movies[it].id }, era.milestoneIds)
    }

    @Test
    fun `era stops between the oldest and newest show the highest ranked pick of their year`() {
        val years = listOf(1980, 1980, 1990, 1990, 2000, 2000, 2010, 2010, 2010)
        val movies = years.map { movie(year = it) }
        val ranking = movies.reversed().map { it.globalMovieId }

        val era = calculate(movies.map { pick(it, me to (0 to 0)) }, ranking = ranking).era!!

        // The best of 2010 is also the newest pick, so its other stop falls to the runner-up.
        assertEquals(listOf(0, 3, 5, 7, 8).map { movies[it].id }, era.milestoneIds)
    }

    @Test
    fun `IMDb disagreements go both ways`() {
        val championed = movie(imdb = "5.0")
        val dismissed = movie(imdb = "8.5")
        val stats = calculate(
            listOf(pick(championed, me to (0 to 0)), pick(dismissed, me to (5 to 5)), pick(movie(imdb = "8.0"), me to (0 to 0))),
        )

        assertEquals(championed.id, stats.championedMovieId)
        assertEquals(dismissed.id, stats.dismissedMovieId)
    }

    @Test
    fun `loving a movie IMDb rates about average is not a disagreement`() {
        val stats = calculate(listOf("7.2", "7.4", "7.5").map { pick(movie(imdb = it), me to (0 to 0)) })

        assertNull(stats.championedMovieId)
    }

    @Test
    fun `hit and flop come from how others scored the member's picks`() {
        val hit = movie(chosenBy = me)
        val flop = movie(chosenBy = me)
        val stats = calculate(
            listOf(
                pick(hit, me to (3 to 3), friend to (0 to 0)),
                pick(flop, me to (0 to 0), friend to (5 to 5)),
                pick(movie(chosenBy = friend), me to (5 to 5), friend to (0 to 0)),
            ),
        )

        assertEquals(hit.id to flop.id, stats.hitMovieId to stats.flopMovieId)
    }

    @Test
    fun `top movies follow the ranking, limited to this year's five best`() {
        val movies = List(10) { movie() }
        val ranking = listOf(Uuid.random()) + movies.reversed().map { it.globalMovieId }

        val stats = calculate(movies.map { pick(it, me to (0 to 0)) }, ranking = ranking)

        assertEquals(movies.reversed().take(5).map { it.id }, stats.topMovieIds)
    }

    @Test
    fun `bottom movies start from the worst and never overlap the top ones`() {
        val movies = List(10) { movie() }
        val ranking = movies.map { it.globalMovieId }
        val picks = movies.map { pick(it, me to (0 to 0)) }

        assertEquals(movies.reversed().take(5).map { it.id }, calculate(picks, ranking = ranking).bottomMovieIds)
    }

    @Test
    fun `a short ranking is split in half, and the top gets the odd one`() {
        val movies = List(7) { movie() }
        val ranking = movies.map { it.globalMovieId }
        val picks = movies.map { pick(it, me to (0 to 0)) }

        val seven = calculate(picks, ranking = ranking)
        assertEquals(movies.take(4).map { it.id }, seven.topMovieIds)
        assertEquals(movies.takeLast(3).reversed().map { it.id }, seven.bottomMovieIds)

        val one = calculate(picks, ranking = ranking, placed = ranking.take(1))
        assertEquals(listOf(movies.first().id), one.topMovieIds)
        assertEquals(emptyList(), one.bottomMovieIds)
    }

    @Test
    fun `movies the member never placed stay out of the top and the bottom`() {
        val movies = List(12) { movie() }
        val ranking = movies.map { it.globalMovieId }
        val picks = movies.map { pick(it, me to (0 to 0)) }

        val few = calculate(picks, ranking = ranking, placed = ranking.take(3))
        assertEquals(movies.take(2).map { it.id }, few.topMovieIds)
        assertEquals(listOf(movies[2].id), few.bottomMovieIds)

        val enough = calculate(picks, ranking = ranking, placed = ranking.take(10))
        assertEquals(movies.subList(5, 10).reversed().map { it.id }, enough.bottomMovieIds)
        assertEquals(movies.take(10).map { it.id }, enough.placedMovieIds)
    }

    @Test
    fun `a director needs two different movies, not one movie picked twice`() {
        val first = movie(director = "Someone")
        val again = first.copy(id = Uuid.random())
        val other = movie(director = "Somebody else")

        val stats = calculate(listOf(first, again, other).map { pick(it, me to (0 to 0)) })

        assertNull(stats.director)
    }

    @Test
    fun `the director's movies follow the member's ranking, not the ratings`() {
        val movies = List(3) { movie(director = "Someone") }
        val picks = movies.mapIndexed { index, movie -> pick(movie, me to (index to index)) }

        val stats = calculate(picks, ranking = listOf(movies[1], movies[2], movies[0]).map { it.globalMovieId })

        assertEquals(listOf(movies[1].id, movies[2].id, movies[0].id), stats.director?.movieIds)
    }

    @Test
    fun `the watched list carries this member's own ratings`() {
        val picks = List(3) { pick(movie(), friend to (2 to 2), me to (it to it + 1)) }

        val reviews = calculate(picks).watched.map { it.review }

        assertEquals(
            List(3) { quality[it].id to sentiment[it + 1].id },
            reviews.map { it.qualityOptionId to it.sentimentOptionId },
        )
    }

    @Test
    fun `history sums up each earlier year with ratings, oldest first`() {
        val first = List(2) { movie(runtime = 100, director = "Someone", countries = listOf("US")) }
        val second = List(12) { movie(runtime = 90, director = "Someone") }
        val current = List(2) { movie(director = "Someone") }

        fun picks(movies: List<MovieRow>) = movies.map { pick(it, me to (0 to 0)) }.toTypedArray()

        val stats = calculator(
            year = listOf(meeting(LocalDate(2026, 1, 3), *picks(current))),
            earlier = listOf(
                meeting(LocalDate(2025, 1, 3), *picks(second)),
                meeting(LocalDate(2024, 1, 3), *picks(first)),
                meeting(LocalDate(2023, 1, 3), pick(movie(), friend to (0 to 0))),
            ),
            ranking = (second + first).map { it.globalMovieId },
        ).calculate()

        assertEquals(listOf(2024, 2025), stats.history.map { it.year })
        assertEquals(listOf(2, 12), stats.history.map { it.movieCount })
        assertEquals(200, stats.history.first().runtimeMinutes)
        assertEquals(listOf(2, 12), stats.history.map { it.quality.first().count })
        assertEquals(listOf(2, 12), stats.history.map { it.sentiment.first().count })
        assertEquals(listOf("US"), stats.history.first().countries.map { it.label })
        assertEquals(listOf(first.first().id, second.first().id), stats.history.map { it.topMovieId })
        assertEquals(listOf(first.last().id, second.last().id), stats.history.map { it.bottomMovieId })
        assertEquals((first + second).map { it.id }.toSet(), stats.director!!.earlierMovieIds.toSet())
        assertTrue(stats.movies.map { it.id }.containsAll(stats.director.earlierMovieIds))
    }

    @Test
    fun `every referenced movie is included in the movie list`() {
        val picks = List(6) {
            pick(
                movie(genres = listOf("Drama"), year = 1990 + it, imdb = "7.$it", runtime = 90 + it, director = "Someone"),
                me to (it to 5 - it),
                friend to (5 - it to it),
            )
        }
        val stats = calculate(picks)
        val referenced = stats.splits.map { it.movieId } + stats.director!!.movieIds + stats.era!!.milestoneIds +
            stats.perfectMatchIds + stats.topMovieIds +
            listOfNotNull(
                stats.totals.longestMovieId,
                stats.totals.shortestMovieId,
                stats.headVsHeartMovieId,
                stats.championedMovieId,
                stats.dismissedMovieId,
                stats.hitMovieId,
                stats.flopMovieId,
            )

        assertEquals(emptySet(), referenced.toSet() - stats.movies.map { it.id }.toSet())
    }

    /** Each rating is a number of movies, and the quality and sentiment option they all got. */
    private fun personalityOf(vararg ratings: Pair<Int, Pair<Int, Int>>): PersonalityType? =
        calculate(ratings.flatMap { (count, rating) -> List(count) { pick(movie(), me to rating) } }).personality?.type

    private fun calculate(
        picks: List<MeetingMoviePick>,
        member: Uuid = me,
        companions: List<Uuid> = listOf(friend),
        ranking: List<Uuid> = emptyList(),
        placed: List<Uuid> = ranking,
    ) = calculator(
        listOf(meeting(LocalDate(2026, 1, 3), *picks.toTypedArray())),
        emptyList(),
        member,
        companions,
        ranking,
        placed,
    ).calculate()

    private fun calculator(
        year: List<MeetingWithPicks>,
        earlier: List<MeetingWithPicks> = emptyList(),
        member: Uuid = me,
        companions: List<Uuid> = listOf(friend),
        ranking: List<Uuid> = emptyList(),
        placed: List<Uuid> = ranking,
    ) = WrappedCalculator(member, companions, scales, year, earlier, ranking, placed)

    private fun meeting(date: LocalDate, vararg picks: MeetingMoviePick) =
        MeetingWithPicks(Uuid.random(), Uuid.random(), date, movies = picks.toList(), episodes = emptyList())

    /** Ratings are given as `quality position to sentiment position`. */
    private fun pick(movie: MovieRow, vararg ratings: Pair<Uuid, Pair<Int?, Int?>>) = MeetingMoviePick(
        movie,
        ratings.map { (memberId, positions) ->
            MovieReviewRow(
                movie.globalMovieId,
                memberId,
                positions.first?.let { quality[it].id },
                positions.second?.let { sentiment[it].id },
            )
        },
    )

    private fun options(count: Int): List<RatingOptionRow> {
        val scaleId = Uuid.random()
        return List(count) { RatingOptionRow(Uuid.random(), scaleId, "Option $it", it, "#FFFFFF") }
    }

    private fun movie(
        chosenBy: Uuid = me,
        genres: List<String>? = null,
        countries: List<String>? = null,
        year: Int? = null,
        runtime: Int? = null,
        imdb: String? = null,
        director: String? = null,
    ) = MovieRow(
        id = Uuid.random(),
        globalMovieId = Uuid.random(),
        meetingId = Uuid.random(),
        chosenById = chosenBy,
        imdbId = "tt0000000",
        originalTitle = "A Movie",
        translations = emptyList(),
        displayTitlePreference = ORIGINAL,
        genre = genres,
        originCountry = countries,
        year = year,
        director = director,
        runtimeMinutes = runtime,
        imdbRating = imdb?.let { BigDecimal(it) },
        createdAt = Clock.System.now(),
    )
}
