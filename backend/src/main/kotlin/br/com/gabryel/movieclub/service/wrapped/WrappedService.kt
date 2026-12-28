package br.com.gabryel.movieclub.service.wrapped

import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.exception.NotFoundException
import br.com.gabryel.movieclub.service.ClubService
import br.com.gabryel.movieclub.service.MeetingService
import br.com.gabryel.movieclub.service.RankingService
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlin.time.Clock
import kotlin.uuid.Uuid

class WrappedService(
    private val meetingRepository: MeetingRepository,
    private val meetingService: MeetingService,
    private val clubService: ClubService,
    private val rankingService: RankingService,
    private val today: () -> LocalDate = { Clock.System.now().toLocalDateTime(TimeZone.UTC).date },
) {
    /** Years whose last meeting has already happened, newest first. */
    fun listYears(clubId: Uuid, viewerMemberId: Uuid): List<Int> {
        clubService.requireMembership(clubId, viewerMemberId)
        return finishedYears(meetingRepository.listByClub(clubId).map { it.date })
    }

    fun getWrapped(clubId: Uuid, viewerMemberId: Uuid, year: Int, memberId: Uuid = viewerMemberId): WrappedStats {
        clubService.requireMembership(clubId, viewerMemberId)
        val memberIds = clubService.rotationOrder(clubId)
        if (memberId !in memberIds) throw NotFoundException("Member not found in this club")

        val meetings = meetingRepository.listByClub(clubId)
        if (year !in finishedYears(meetings.map { it.date })) throw NotFoundException("There is no Wrapped for $year yet")

        val picked = meetingService.loadPicks(meetings.filter { it.date.year <= year }, includeEpisodes = false)
        val (inYear, earlier) = picked.partition { it.date.year == year }
        val scales = clubService.getRatingScales(clubId, viewerMemberId)
        val ranking = rankingService.rankPicks(clubId, memberId, picked.flatMap { it.movies }, scales)
        return WrappedCalculator(
            memberId = memberId,
            companionIds = memberIds - memberId,
            scales = scales,
            yearMeetings = inYear,
            earlierMeetings = earlier,
            rankedGlobalIds = ranking.map { it.movie.globalMovieId },
            placedGlobalIds = ranking.filter { it.position != null }.map { it.movie.globalMovieId },
        ).calculate()
    }

    private fun finishedYears(dates: List<LocalDate>): List<Int> = dates
        .groupBy { it.year }
        .filterValues { it.max() < today() }
        .keys
        .sortedDescending()
}
