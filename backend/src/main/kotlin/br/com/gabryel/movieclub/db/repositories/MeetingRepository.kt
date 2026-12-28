package br.com.gabryel.movieclub.db.repositories

import br.com.gabryel.movieclub.db.repositories.dto.MeetingRow
import kotlinx.datetime.LocalDate
import kotlin.uuid.Uuid

interface MeetingRepository {
    fun create(clubId: Uuid, date: LocalDate, assignedMemberId: Uuid? = null): MeetingRow

    fun createAll(clubId: Uuid, entries: List<Pair<LocalDate, Uuid?>>): List<MeetingRow>

    fun findById(id: Uuid): MeetingRow?

    fun findByClubAndDate(clubId: Uuid, date: LocalDate): MeetingRow?

    fun listByClub(clubId: Uuid, year: Int? = null): List<MeetingRow>

    /** Generalizes [listByClub]'s own year-only filter to an arbitrary inclusive date range, for the dashboard's
     * month/grouped-period filtering -- a bare year doesn't fit a "specific month" or "grouped months" period. */
    fun listByClubInRange(clubId: Uuid, from: LocalDate? = null, to: LocalDate? = null): List<MeetingRow>

    fun listYears(clubId: Uuid): List<Int>

    fun updateDate(id: Uuid, date: LocalDate): MeetingRow

    fun updateAssignedMember(id: Uuid, assignedMemberId: Uuid? = null): MeetingRow

    fun delete(id: Uuid)
}
