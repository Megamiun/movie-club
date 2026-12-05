package br.com.gabryel.movieclub.db.repositories.exposed

import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.dto.MeetingRow
import br.com.gabryel.movieclub.db.tables.Meetings
import kotlinx.datetime.LocalDate
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder.ASC
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.greaterEq
import org.jetbrains.exposed.v1.core.lessEq
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.transactions.transaction
import org.jetbrains.exposed.v1.jdbc.update
import kotlin.uuid.Uuid

class ExposedMeetingRepository : MeetingRepository {
    override fun create(clubId: Uuid, date: LocalDate, assignedMemberId: Uuid?): MeetingRow = transaction {
        val result = Meetings.insert {
            it[Meetings.clubId] = clubId
            it[Meetings.date] = date
            it[Meetings.assignedMemberId] = assignedMemberId
        }
        toRow(result.resultedValues!!.single())
    }

    override fun findById(id: Uuid): MeetingRow? = transaction {
        Meetings
            .selectAll()
            .where { Meetings.id eq id }
            .map(::toRow)
            .singleOrNull()
    }

    override fun findByClubAndDate(clubId: Uuid, date: LocalDate): MeetingRow? = transaction {
        Meetings
            .selectAll()
            .where { (Meetings.clubId eq clubId) and (Meetings.date eq date) }
            .map(::toRow)
            .singleOrNull()
    }

    override fun listByClub(clubId: Uuid, year: Int?): List<MeetingRow> = transaction {
        Meetings
            .selectAll()
            .where {
                if (year == null) {
                    Meetings.clubId eq clubId
                } else {
                    (Meetings.clubId eq clubId) and
                        (Meetings.date greaterEq LocalDate(year, 1, 1)) and
                        (Meetings.date lessEq LocalDate(year, 12, 31))
                }
            }
            .orderBy(Meetings.date to ASC)
            .map(::toRow)
    }

    override fun listYears(clubId: Uuid): List<Int> = transaction {
        Meetings
            .select(Meetings.date)
            .where { Meetings.clubId eq clubId }
            .map { it[Meetings.date].year }
            .distinct()
            .sortedDescending()
    }

    override fun updateDate(id: Uuid, date: LocalDate): MeetingRow = transaction {
        Meetings.update({ Meetings.id eq id }) {
            it[Meetings.date] = date
        }
        findById(id)!!
    }

    override fun updateAssignedMember(id: Uuid, assignedMemberId: Uuid?): MeetingRow = transaction {
        Meetings.update({ Meetings.id eq id }) {
            it[Meetings.assignedMemberId] = assignedMemberId
        }
        findById(id)!!
    }

    override fun delete(id: Uuid) {
        transaction {
            Meetings.deleteWhere { Meetings.id eq id }
        }
    }

    private fun toRow(row: ResultRow) = MeetingRow(
        id = row[Meetings.id].value,
        clubId = row[Meetings.clubId].value,
        date = row[Meetings.date],
        assignedMemberId = row[Meetings.assignedMemberId]?.value,
    )
}
