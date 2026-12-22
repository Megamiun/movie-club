package br.com.gabryel.movieclub.db.repositories.dto

/** The title-resolution subset of a Movie/Series catalog row -- lets a [WatchlistEntryRow], which has no
 * per-pick override fields of its own, carry the same title info. */
data class CatalogTitleInfo(
    val originalLanguage: String? = null,
    val translations: List<Translation> = emptyList(),
    val originCountry: List<String>? = null,
)
