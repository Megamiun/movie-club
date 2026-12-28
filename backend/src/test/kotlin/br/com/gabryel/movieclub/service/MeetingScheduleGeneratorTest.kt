package br.com.gabryel.movieclub.service

import kotlinx.datetime.DayOfWeek.MONDAY
import kotlinx.datetime.DayOfWeek.TUESDAY
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.uuid.Uuid

class MeetingScheduleGeneratorTest {
    private val a = Uuid.parse("00000000-0000-0000-0000-00000000000a")
    private val b = Uuid.parse("00000000-0000-0000-0000-00000000000b")
    private val c = Uuid.parse("00000000-0000-0000-0000-00000000000c")
    private val rotation = listOf(a, b, c)

    @Test
    fun `weekly meetings fall on the chosen weekday and rotate through members`() {
        val plan = MeetingScheduleGenerator.plan(
            from = LocalDate(2027, 1, 1),
            to = LocalDate(2027, 1, 31),
            frequency = RecurrenceFrequency.WEEKLY,
            dayOfWeek = MONDAY,
            dayOfMonth = null,
            rotation = rotation,
            history = emptyList(),
        )

        assertEquals(
            listOf(
                LocalDate(2027, 1, 4) to a,
                LocalDate(2027, 1, 11) to b,
                LocalDate(2027, 1, 18) to c,
                LocalDate(2027, 1, 25) to a,
            ),
            plan.map { it.date to it.assignedMemberId },
        )
    }

    @Test
    fun `existing dates are skipped and do not use up a rotation slot`() {
        val plan = MeetingScheduleGenerator.plan(
            from = LocalDate(2027, 1, 1),
            to = LocalDate(2027, 1, 31),
            frequency = RecurrenceFrequency.WEEKLY,
            dayOfWeek = MONDAY,
            dayOfMonth = null,
            rotation = rotation,
            history = listOf(LocalDate(2027, 1, 11) to b),
        )

        assertEquals(
            listOf(
                LocalDate(2027, 1, 4) to a,
                LocalDate(2027, 1, 18) to c,
                LocalDate(2027, 1, 25) to a,
            ),
            plan.map { it.date to it.assignedMemberId },
        )
    }

    @Test
    fun `owner follows the previous meeting in date order and wraps around`() {
        val plan = MeetingScheduleGenerator.plan(
            from = LocalDate(2027, 1, 1),
            to = LocalDate(2027, 1, 31),
            frequency = RecurrenceFrequency.WEEKLY,
            dayOfWeek = MONDAY,
            dayOfMonth = null,
            rotation = rotation,
            history = listOf(LocalDate(2026, 12, 28) to b, LocalDate(2027, 1, 25) to c),
        )

        assertEquals(listOf(LocalDate(2027, 1, 4), LocalDate(2027, 1, 11), LocalDate(2027, 1, 18)), plan.map { it.date })
        assertEquals(listOf(c, a, b), plan.map { it.assignedMemberId })
    }

    @Test
    fun `a gap in the schedule follows the meeting before it`() {
        val plan = MeetingScheduleGenerator.plan(
            from = LocalDate(2027, 1, 1),
            to = LocalDate(2027, 1, 31),
            frequency = RecurrenceFrequency.WEEKLY,
            dayOfWeek = MONDAY,
            dayOfMonth = null,
            rotation = rotation,
            history = listOf(LocalDate(2027, 1, 4) to a, LocalDate(2027, 1, 18) to c),
        )

        assertEquals(listOf(LocalDate(2027, 1, 11), LocalDate(2027, 1, 25)), plan.map { it.date })
        assertEquals(listOf(b, a), plan.map { it.assignedMemberId })
    }

    @Test
    fun `meetings without an assigned member keep the rotation where it was`() {
        val plan = MeetingScheduleGenerator.plan(
            from = LocalDate(2027, 1, 1),
            to = LocalDate(2027, 1, 31),
            frequency = RecurrenceFrequency.WEEKLY,
            dayOfWeek = MONDAY,
            dayOfMonth = null,
            rotation = rotation,
            history = listOf(
                LocalDate(2027, 1, 4) to a,
                LocalDate(2027, 1, 11) to null,
                LocalDate(2027, 1, 18) to null,
            ),
        )

        assertEquals(listOf(LocalDate(2027, 1, 25)), plan.map { it.date })
        assertEquals(listOf(b), plan.map { it.assignedMemberId })
    }

    @Test
    fun `monthly meetings land on the chosen day of each month in range`() {
        val plan = MeetingScheduleGenerator.plan(
            from = LocalDate(2027, 1, 1),
            to = LocalDate(2027, 3, 31),
            frequency = RecurrenceFrequency.MONTHLY,
            dayOfWeek = null,
            dayOfMonth = 15,
            rotation = rotation,
            history = emptyList(),
        )

        assertEquals(
            listOf(LocalDate(2027, 1, 15), LocalDate(2027, 2, 15), LocalDate(2027, 3, 15)),
            plan.map { it.date },
        )
    }

    @Test
    fun `monthly meetings outside the period are excluded at both ends`() {
        val plan = MeetingScheduleGenerator.plan(
            from = LocalDate(2027, 1, 20),
            to = LocalDate(2027, 3, 10),
            frequency = RecurrenceFrequency.MONTHLY,
            dayOfWeek = null,
            dayOfMonth = 15,
            rotation = rotation,
            history = emptyList(),
        )

        assertEquals(listOf(LocalDate(2027, 2, 15)), plan.map { it.date })
    }

    @Test
    fun `weekly meetings include the leap day`() {
        val plan = MeetingScheduleGenerator.plan(
            from = LocalDate(2028, 2, 26),
            to = LocalDate(2028, 3, 7),
            frequency = RecurrenceFrequency.WEEKLY,
            dayOfWeek = TUESDAY,
            dayOfMonth = null,
            rotation = rotation,
            history = emptyList(),
        )

        assertEquals(listOf(LocalDate(2028, 2, 29), LocalDate(2028, 3, 7)), plan.map { it.date })
    }
}
