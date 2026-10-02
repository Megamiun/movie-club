package br.com.gabryel.movieclub.db.repositories

import br.com.gabryel.movieclub.db.ClubRole
import br.com.gabryel.movieclub.db.repositories.dto.ClubMembershipRow
import br.com.gabryel.movieclub.db.repositories.dto.ClubRow
import kotlin.uuid.Uuid

interface ClubRepository {
    fun create(name: String): ClubRow

    fun findById(id: Uuid): ClubRow?

    fun updateLanguagePreferences(clubId: Uuid, preferredLanguages: List<String>, ignoredLanguages: List<String>): ClubRow

    fun addMember(clubId: Uuid, memberId: Uuid, role: ClubRole, rotationOrder: Int, color: String? = null): ClubMembershipRow

    fun findMembership(clubId: Uuid, memberId: Uuid): ClubMembershipRow?

    fun listMembers(clubId: Uuid): List<ClubMembershipRow>

    fun listClubsForMember(memberId: Uuid): List<ClubRow>

    fun updateRole(clubId: Uuid, memberId: Uuid, role: ClubRole): ClubMembershipRow

    fun updateRotationOrder(clubId: Uuid, memberId: Uuid, rotationOrder: Int): ClubMembershipRow

    fun updateColor(clubId: Uuid, memberId: Uuid, color: String): ClubMembershipRow

    fun updatePublicVisibility(clubId: Uuid, isPubliclyViewable: Boolean): ClubRow

    fun updateReviewsPublic(clubId: Uuid, memberId: Uuid, reviewsPublic: Boolean): ClubMembershipRow

    fun updateWatchlistPublic(clubId: Uuid, memberId: Uuid, watchlistPublic: Boolean): ClubMembershipRow

    fun countAdmins(clubId: Uuid): Int

    fun removeMember(clubId: Uuid, memberId: Uuid)
}
