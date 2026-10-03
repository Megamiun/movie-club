package br.com.gabryel.movieclub.db

enum class ClubRole { ADMIN, MEMBER }

enum class RatingScaleType { QUALITY, SENTIMENT }

/** LANGUAGE resolves against a pick's own `displayLanguageCode` (a specific TMDB translation, chosen by the club --
 * see [br.com.gabryel.movieclub.db.repositories.dto.Translation]) rather than a fixed language like the old
 * ENGLISH value did; ENGLISH was removed since it was never actually resolved anywhere, LANGUAGE supersedes it. */
enum class DisplayTitlePreference { ORIGINAL, CUSTOM, LANGUAGE }

enum class MediaItemType { MOVIE, SERIES, EPISODE }

/** What an [br.com.gabryel.movieclub.db.tables.EntityHistory] row is about -- `*_REVIEW` entity ids are always the
 * *global* entity (movie/episode/season/series), matching how reviews themselves are keyed (see
 * [br.com.gabryel.movieclub.db.repositories.dto.MovieRow.globalMovieId]'s doc for why Movie is no exception).
 * `MEETING_MOVIE`/`MEETING_EPISODE` cover a pick/assignment being added to or removed from a meeting -- distinct
 * from a review, which is about the rating itself, not the scheduling fact. */
enum class EntityType {
    MOVIE_REVIEW,
    EPISODE_REVIEW,
    SEASON_REVIEW,
    SERIES_REVIEW,
    MEETING,
    WATCHLIST_ENTRY,
    MEETING_MOVIE,
    MEETING_EPISODE,
}
