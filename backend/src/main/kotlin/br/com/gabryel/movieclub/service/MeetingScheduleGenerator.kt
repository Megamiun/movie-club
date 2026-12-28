package br.com.gabryel.movieclub.service

import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.plus
import kotlin.uuid.Uuid

object MeetingScheduleGenerator {
    fun plan(
        from: LocalDate,
        to: LocalDate,
        frequency: RecurrenceFrequency,
        dayOfWeek: DayOfWeek?,
        dayOfMonth: Int?,
        rotation: List<Uuid>,
        history: List<Pair<LocalDate, Uuid?>>,
    ): List<PlannedMeeting> {
        require(rotation.isNotEmpty()) { "Rotation must have at least one member" }
        val slotDates = slots(from, to, frequency, dayOfWeek, dayOfMonth).toSet()
        val takenBy = history.associate { it.first to it.second }
        val dates = (history.map { it.first } + slotDates).distinct().sorted()
        var previous: Uuid? = null
        val planned = mutableListOf<PlannedMeeting>()
        for (date in dates) {
            if (date in takenBy) {
                val owner = takenBy[date]
                if (owner != null) previous = owner
            } else if (date in slotDates) {
                val owner = nextInRotation(rotation, previous)
                planned.add(PlannedMeeting(date, owner))
                previous = owner
            }
        }
        return planned
    }

    private fun nextInRotation(rotation: List<Uuid>, previous: Uuid?): Uuid {
        val index = if (previous == null) -1 else rotation.indexOf(previous)
        return rotation[(index + 1) % rotation.size]
    }

    fun slots(
        from: LocalDate,
        to: LocalDate,
        frequency: RecurrenceFrequency,
        dayOfWeek: DayOfWeek?,
        dayOfMonth: Int?,
    ): List<LocalDate> = when (frequency) {
        RecurrenceFrequency.WEEKLY -> weeklyDates(from, to, requireNotNull(dayOfWeek))
        RecurrenceFrequency.MONTHLY -> monthlyDates(from, to, requireNotNull(dayOfMonth))
    }

    private fun weeklyDates(from: LocalDate, to: LocalDate, dayOfWeek: DayOfWeek): List<LocalDate> {
        val offset = (dayOfWeek.ordinal - from.dayOfWeek.ordinal + 7) % 7
        return generateSequence(from.plus(offset, DateTimeUnit.DAY)) { it.plus(7, DateTimeUnit.DAY) }
            .takeWhile { it <= to }
            .toList()
    }

    private fun monthlyDates(from: LocalDate, to: LocalDate, dayOfMonth: Int): List<LocalDate> {
        val firstOfMonth = LocalDate(from.year, from.month, 1)
        return generateSequence(firstOfMonth) { it.plus(1, DateTimeUnit.MONTH) }
            .takeWhile { it <= to }
            .map { LocalDate(it.year, it.month, dayOfMonth) }
            .filter { it in from..to }
            .toList()
    }
}
