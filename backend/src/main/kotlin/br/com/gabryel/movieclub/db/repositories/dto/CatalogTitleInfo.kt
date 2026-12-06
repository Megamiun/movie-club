package br.com.gabryel.movieclub.db.repositories.dto

/** Subset of a Movie/Series catalog row needed for `resolveTitle` (frontend/src/utils/title.ts) -- lets a
 * [WatchlistEntryRow], which has no per-pick override fields of its own, resolve a display title the same way. */
data class CatalogTitleInfo(
    val originalLanguage: String? = null,
    val translations: List<Translation> = emptyList(),
)
