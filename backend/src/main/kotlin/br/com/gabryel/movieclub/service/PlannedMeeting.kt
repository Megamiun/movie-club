package br.com.gabryel.movieclub.service

import kotlinx.datetime.LocalDate
import kotlin.uuid.Uuid

data class PlannedMeeting(val date: LocalDate, val assignedMemberId: Uuid)
