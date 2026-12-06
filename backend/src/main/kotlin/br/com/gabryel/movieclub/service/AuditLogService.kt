package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.EntityType
import br.com.gabryel.movieclub.db.repositories.EntityHistoryRepository
import kotlin.uuid.Uuid

/** Records who changed what, scoped to reviews, meeting creation, watchlist edits, and meeting media changes --
 * not DB triggers, which would need session-variable plumbing to know who's acting when `actingMemberId` is
 * already in scope here. [record] is fire-and-forget ([runCatching]): a logging failure must never block the
 * operation it's describing.
 *
 * [oldValue]/[newValue] are small key-value snapshots (e.g. `{"optionId": "<uuid-or-null>"}`) rather than a
 * pre-resolved label, so the shape can grow a new key later without a migration. A create has `oldValue = null`;
 * a delete has `newValue = null`. */
class AuditLogService(private val entityHistoryRepository: EntityHistoryRepository) {
    fun record(
        clubId: Uuid,
        entityType: EntityType,
        entityId: Uuid,
        field: String,
        changedBy: Uuid,
        subjectMemberId: Uuid? = null,
        oldValue: Map<String, String?>? = null,
        newValue: Map<String, String?>? = null,
    ) {
        runCatching {
            entityHistoryRepository.record(clubId, entityType, entityId, field, changedBy, subjectMemberId, oldValue, newValue)
        }
    }
}
