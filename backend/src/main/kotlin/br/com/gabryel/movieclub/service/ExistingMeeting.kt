package br.com.gabryel.movieclub.service

import kotlinx.datetime.LocalDate
import kotlin.uuid.Uuid

data class ExistingMeeting(val date: LocalDate, val assignedMemberId: Uuid?, val placement: MeetingPlacement)
