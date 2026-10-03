package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.EntityType
import br.com.gabryel.movieclub.db.repositories.EntityHistoryRepository
import kotlin.uuid.Uuid

/** Records who changed what, for four areas only -- reviews (Movie/Episode/Season/Series), meeting creation,
 * watchlist edits, and adding/removing media to a meeting. Deliberately not "any mutable entity": this is the
 * narrowed scope settled on after considering (and rejecting) both a broader instrumentation sweep and DB
 * triggers -- triggers would need `SET LOCAL`-style session-variable plumbing just to know who's acting, context
 * every service method here already has for free as `actingMemberId`, and would add a PL/pgSQL toolchain with no
 * other precedent in this codebase. [record] is fire-and-forget: a logging failure must never block the actual
 * operation it's describing, so every call is wrapped in [runCatching] here rather than left to each of the six
 * calling services to remember individually.
 *
 * [oldValue]/[newValue] are small, flexible key-value snapshots (e.g. `{"optionId": "<uuid-or-null>"}`) rather
 * than a label pre-resolved at write time -- cheaper to write, and the map shape can grow a new key for a given
 * [EntityType]/`field` pair later without a schema migration. A create is `oldValue = null`; a delete is
 * `newValue = null`; an update sets both. */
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
