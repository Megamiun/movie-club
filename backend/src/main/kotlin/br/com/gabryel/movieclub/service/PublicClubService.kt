package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.repositories.ClubRepository
import br.com.gabryel.movieclub.db.repositories.MeetingRepository
import br.com.gabryel.movieclub.db.repositories.MemberRepository
import br.com.gabryel.movieclub.db.repositories.RatingScaleRepository
import br.com.gabryel.movieclub.db.repositories.dto.ClubMembershipRow
import br.com.gabryel.movieclub.db.repositories.dto.ClubRow
import br.com.gabryel.movieclub.db.repositories.dto.WatchlistEntryRow
import kotlin.uuid.Uuid

data class PublicMember(val id: Uuid, val name: String, val color: String?)

data class PublicClubBundle(val club: ClubRow, val ratingScales: List<RatingScaleWithOptions>)

data class PublicMeetingsBundle(val members: List<PublicMember>, val meetings: List<MeetingWithPicks>)

data class PublicWatchlistBundle(val members: List<PublicMember>, val entries: List<WatchlistEntryRow>)

/** Owns every public/unauthenticated-view filtering rule, kept out of [ClubService]/[MeetingService]/
 * [WatchlistService] so none of those three grow public-only branches -- this is the one place that composes
 * them for an anonymous viewer, the same "cross-entity orchestration lives in a service, not a repository"
 * posture this codebase already uses elsewhere (see CLAUDE.md's Movie/Series sections).
 *
 * Visibility rules (confirmed with the product owner, not guessed): a member's own
 * [ClubMembershipRow.reviewsPublic] = false hides their *entire* pick -- not just their rating/comment -- when
 * they're that pick's chooser; when they're only a reviewer on someone else's still-visible pick, just their own
 * review entry is dropped, the pick itself stays. [ClubMembershipRow.watchlistPublic] = false hides that
 * member's whole watchlist section, nothing partial. A meeting's own `assignedMemberId` is dropped from the
 * public response outright, never gated -- there's no public member roster to justify surfacing it independent
 * of any specific pick's own chooser/reviewer flags. An episode pick with no linked series (so no chooser to
 * check at all) is kept, with only its own reviews filtered -- "nothing to hide behind" isn't the same as
 * "hidden". */
class PublicClubService(
    private val clubService: ClubService,
    private val clubRepository: ClubRepository,
    private val memberRepository: MemberRepository,
    private val meetingRepository: MeetingRepository,
    private val meetingService: MeetingService,
    private val watchlistService: WatchlistService,
    private val ratingScaleRepository: RatingScaleRepository,
) {
    fun getPublicClub(clubId: Uuid): PublicClubBundle {
        val club = clubService.requirePubliclyViewable(clubId)
        val ratingScales = ratingScaleRepository.findScales(clubId).map { scale ->
            RatingScaleWithOptions(scale.id, scale.type, ratingScaleRepository.findOptions(scale.id))
        }
        return PublicClubBundle(club, ratingScales)
    }

    fun listPublicMeetings(clubId: Uuid): PublicMeetingsBundle {
        clubService.requirePubliclyViewable(clubId)
        val memberships = clubRepository.listMembers(clubId)
        val reviewsPublicByMember = memberships.associate { it.memberId to it.reviewsPublic }

        val filtered = meetingService.loadPicks(meetingRepository.listByClub(clubId)).map { meeting ->
            meeting.copy(
                assignedMemberId = null,
                movies = meeting.movies.mapNotNull { filterMoviePick(it, reviewsPublicByMember) },
                episodes = meeting.episodes.mapNotNull { filterEpisodePick(it, reviewsPublicByMember) },
            )
        }
        return PublicMeetingsBundle(resolveMembers(collectSurfacedMemberIds(filtered), memberships), filtered)
    }

    suspend fun listPublicWatchlist(clubId: Uuid): PublicWatchlistBundle {
        clubService.requirePubliclyViewable(clubId)
        val memberships = clubRepository.listMembers(clubId)
        val publicMemberIds = memberships.filter { it.watchlistPublic }.map { it.memberId }.toSet()
        val entries = watchlistService.listPublicEntries(clubId, publicMemberIds)
        return PublicWatchlistBundle(resolveMembers(publicMemberIds, memberships), entries)
    }

    private fun filterMoviePick(pick: MeetingMoviePick, reviewsPublicByMember: Map<Uuid, Boolean>): MeetingMoviePick? {
        if (reviewsPublicByMember[pick.movie.chosenById] != true) return null
        return pick.copy(reviews = pick.reviews.filter { reviewsPublicByMember[it.memberId] == true })
    }

    private fun filterEpisodePick(pick: MeetingEpisodePick, reviewsPublicByMember: Map<Uuid, Boolean>): MeetingEpisodePick? {
        val chooserId = pick.series?.chosenById
        if (chooserId != null && reviewsPublicByMember[chooserId] != true) return null
        return pick.copy(reviews = pick.reviews.filter { reviewsPublicByMember[it.memberId] == true })
    }

    private fun collectSurfacedMemberIds(meetings: List<MeetingWithPicks>): Set<Uuid> = buildSet {
        meetings.forEach { meeting ->
            meeting.movies.forEach { pick ->
                add(pick.movie.chosenById)
                pick.reviews.forEach { add(it.memberId) }
            }
            meeting.episodes.forEach { pick ->
                pick.series?.let { add(it.chosenById) }
                pick.reviews.forEach { add(it.memberId) }
            }
        }
    }

    private fun resolveMembers(memberIds: Set<Uuid>, memberships: List<ClubMembershipRow>): List<PublicMember> {
        if (memberIds.isEmpty()) return emptyList()
        val membershipById = memberships.associateBy { it.memberId }
        return memberIds.mapNotNull { id ->
            val membership = membershipById[id] ?: return@mapNotNull null
            val name = memberRepository.findById(id)?.displayName ?: return@mapNotNull null
            PublicMember(id, name, membership.color)
        }
    }
}
