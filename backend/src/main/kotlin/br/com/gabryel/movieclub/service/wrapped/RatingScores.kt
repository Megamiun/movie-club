package br.com.gabryel.movieclub.service.wrapped

import br.com.gabryel.movieclub.service.RatingScaleWithOptions
import br.com.gabryel.movieclub.service.wrapped.RatingTier.HIGH
import br.com.gabryel.movieclub.service.wrapped.RatingTier.LOW
import br.com.gabryel.movieclub.service.wrapped.RatingTier.MIDDLE
import kotlin.uuid.Uuid

/** Places a scale's options on a common 0..1 range (best is 1), so clubs with different scale sizes compare alike. */
class RatingScores(scale: RatingScaleWithOptions? = null) {
    private val rankById = scale?.options.orEmpty().sortedBy { it.position }.withIndex().associate { it.value.id to it.index }
    private val tierSize = (rankById.size + 2) / 3

    val optionIds: List<Uuid> = rankById.keys.toList()

    val hasMiddleTier: Boolean get() = rankById.size > tierSize * 2

    fun score(optionId: Uuid?): Double? {
        val rank = rankById[optionId] ?: return null
        return if (rankById.size == 1) 1.0 else 1.0 - rank.toDouble() / (rankById.size - 1)
    }

    fun tier(optionId: Uuid?): RatingTier? {
        val rank = rankById[optionId] ?: return null
        return when {
            rank < tierSize -> HIGH
            rank >= rankById.size - tierSize -> LOW
            else -> MIDDLE
        }
    }

    fun isBest(optionId: Uuid?): Boolean = rankById[optionId] == 0

    fun isExtreme(optionId: Uuid?): Boolean = isBest(optionId) || rankById[optionId] == rankById.size - 1
}
