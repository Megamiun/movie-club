package br.com.gabryel.movieclub.db.repositories.exposed

import br.com.gabryel.movieclub.db.EntityType
import br.com.gabryel.movieclub.db.repositories.EntityHistoryRepository
import br.com.gabryel.movieclub.db.tables.EntityHistory
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.transactions.transaction
import kotlin.time.Clock
import kotlin.uuid.Uuid

class ExposedEntityHistoryRepository : EntityHistoryRepository {
    override fun record(
        clubId: Uuid,
        entityType: EntityType,
        entityId: Uuid,
        field: String,
        changedBy: Uuid,
        subjectMemberId: Uuid?,
        oldValue: Map<String, String?>?,
        newValue: Map<String, String?>?,
    ) {
        transaction {
            EntityHistory.insert {
                it[EntityHistory.clubId] = clubId
                it[EntityHistory.entityType] = entityType
                it[EntityHistory.entityId] = entityId
                it[EntityHistory.subjectMemberId] = subjectMemberId
                it[EntityHistory.field] = field
                it[EntityHistory.oldValue] = oldValue
                it[EntityHistory.newValue] = newValue
                it[EntityHistory.changedBy] = changedBy
                it[EntityHistory.changedAt] = Clock.System.now()
            }
        }
    }
}
