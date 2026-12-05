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
 * Visibility rules (confirmed with the product owner, not guessed): every pick (movie/episode) a club watched is
 * always shown -- what the club watched is itself not private, only the per-member opinions about it are. A
 * member's own [ClubMembershipRow.reviewsPublic] = false hides that member's own rating/comment wherever it
 * appears, and -- when they're a pick's chooser -- their attribution to it (name/color badge on that pick), but
 * never the pick itself. [ClubMembershipRow.watchlistPublic] = false hides that member's whole watchlist section,
 * nothing partial (a watchlist entry has no equivalent "the item itself is public data" argument a meeting pick
 * does). A meeting's own `assignedMemberId` is dropped from the public response outright, never gated -- there's
 * no public member roster to justify surfacing it independent of any specific pick's own chooser/reviewer flags.
 * An episode pick with no linked series (so no chooser to check at all) keeps its reviews filtered the same way. */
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
                movies = meeting.movies.map { filterMoviePick(it, reviewsPublicByMember) },
                episodes = meeting.episodes.map { filterEpisodePick(it, reviewsPublicByMember) },
            )
        }
        val surfacedMemberIds = collectSurfacedMemberIds(filtered, reviewsPublicByMember)
        return PublicMeetingsBundle(resolveMembers(surfacedMemberIds, memberships), filtered)
    }

    suspend fun listPublicWatchlist(clubId: Uuid): PublicWatchlistBundle {
        clubService.requirePubliclyViewable(clubId)
        val memberships = clubRepository.listMembers(clubId)
        val publicMemberIds = memberships.filter { it.watchlistPublic }.map { it.memberId }.toSet()
        val entries = watchlistService.listPublicEntries(clubId, publicMemberIds)
        return PublicWatchlistBundle(resolveMembers(publicMemberIds, memberships), entries)
    }

    private fun filterMoviePick(pick: MeetingMoviePick, reviewsPublicByMember: Map<Uuid, Boolean>): MeetingMoviePick =
        pick.copy(reviews = pick.reviews.filter { reviewsPublicByMember[it.memberId] == true })

    private fun filterEpisodePick(pick: MeetingEpisodePick, reviewsPublicByMember: Map<Uuid, Boolean>): MeetingEpisodePick =
        pick.copy(reviews = pick.reviews.filter { reviewsPublicByMember[it.memberId] == true })

    /** Only adds a pick's chooser when they've opted their reviews public -- the pick (added via [filterMoviePick]/
     * [filterEpisodePick] above) stays in the response either way, but an opted-out chooser must never resolve to
     * a name/color via [resolveMembers], or their attribution would leak back in through the member lookup even
     * though the pick itself no longer hides to enforce it. Reviewers are always safe to add as-is here -- their
     * review rows were already filtered down to opted-in members before this runs. */
    private fun collectSurfacedMemberIds(
        meetings: List<MeetingWithPicks>,
        reviewsPublicByMember: Map<Uuid, Boolean>,
    ): Set<Uuid> = buildSet {
        meetings.forEach { meeting ->
            meeting.movies.forEach { pick ->
                if (reviewsPublicByMember[pick.movie.chosenById] == true) add(pick.movie.chosenById)
                pick.reviews.forEach { add(it.memberId) }
            }
            meeting.episodes.forEach { pick ->
                val chooserId = pick.series?.chosenById
                if (chooserId != null && reviewsPublicByMember[chooserId] == true) add(chooserId)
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
