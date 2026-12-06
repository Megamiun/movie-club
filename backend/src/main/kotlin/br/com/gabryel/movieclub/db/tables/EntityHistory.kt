package br.com.gabryel.movieclub.db.tables

import br.com.gabryel.movieclub.db.EntityType
import kotlinx.serialization.json.Json
import org.jetbrains.exposed.v1.core.dao.id.UuidTable
import org.jetbrains.exposed.v1.datetime.timestamp
import org.jetbrains.exposed.v1.json.jsonb

/** Append-only audit trail -- see `AuditLogService` for the write path. [entityId] is a plain `uuid` column, not
 * a `reference()`, since which table it points into varies by [entityType] (a polymorphic reference). */
object EntityHistory : UuidTable("entity_history") {
    val clubId = reference("club_id", Clubs)
    val entityType = enumerationByName<EntityType>("entity_type", 32)
    val entityId = uuid("entity_id")

    /** Whose data this is (e.g. whose review, whose watchlist entry) -- null for entity types with no member axis
     * (e.g. a meeting's own creation, an episode's meeting assignment). */
    val subjectMemberId = reference("subject_member_id", Members).nullable()
    val field = varchar("field", 64)

    /** A flexible key-value snapshot rather than a fixed-shape column per entity type, and deliberately not
     * pre-resolved to a human-readable label at write time -- cheaper to write, and extensible without a migration. */
    val oldValue = jsonb<Map<String, String?>>("old_value", Json.Default).nullable()
    val newValue = jsonb<Map<String, String?>>("new_value", Json.Default).nullable()

    val changedBy = reference("changed_by", Members)
    val changedAt = timestamp("changed_at")
}
