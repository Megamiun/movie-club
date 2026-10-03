package br.com.gabryel.movieclub.db.repositories

import br.com.gabryel.movieclub.db.EntityType
import kotlin.uuid.Uuid

interface EntityHistoryRepository {
    fun record(
        clubId: Uuid,
        entityType: EntityType,
        entityId: Uuid,
        field: String,
        changedBy: Uuid,
        subjectMemberId: Uuid? = null,
        oldValue: Map<String, String?>? = null,
        newValue: Map<String, String?>? = null,
    )
}
