package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.repositories.ClubRepository
import br.com.gabryel.movieclub.db.repositories.MemberRepository
import br.com.gabryel.movieclub.db.repositories.dto.ClubRow
import br.com.gabryel.movieclub.db.repositories.dto.MemberRow
import br.com.gabryel.movieclub.exception.ForbiddenException
import br.com.gabryel.movieclub.exception.NotFoundException
import kotlin.uuid.Uuid

const val PROFILE_FAVORITE_COUNT = 4

data class ProfileView(
    val member: MemberRow,
    val sharedClubs: List<ClubRow>,
    val selectedClub: ClubRow,
    val favorites: List<RankedMovie>,
)

class ProfileService(
    private val memberRepository: MemberRepository,
    private val clubRepository: ClubRepository,
    private val rankingService: RankingService,
) {
    /** Visible to the member themselves and to anyone sharing a club with them. Favourites are that member's top
     * movies in one club's ranking -- [clubId] picks which, defaulting to the first club both share. */
    fun getProfile(memberId: Uuid, viewerMemberId: Uuid, clubId: Uuid? = null): ProfileView {
        val member = memberRepository.findById(memberId) ?: throw NotFoundException("Member not found")
        val sharedClubs = if (memberId == viewerMemberId) {
            clubRepository.listClubsForMember(memberId)
        } else {
            val viewerClubIds = clubRepository.listClubsForMember(viewerMemberId).map { it.id }.toSet()
            clubRepository.listClubsForMember(memberId).filter { it.id in viewerClubIds }
        }
        if (sharedClubs.isEmpty()) throw ForbiddenException("You can only see profiles of members you share a club with")

        val selectedClub = sharedClubs.firstOrNull { it.id == clubId } ?: sharedClubs.first()
        val favorites = rankingService.listMovies(selectedClub.id, memberId, viewerMemberId)
            .filter { it.position != null }
            .take(PROFILE_FAVORITE_COUNT)
        return ProfileView(member, sharedClubs, selectedClub, favorites)
    }
}
