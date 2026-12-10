package br.com.gabryel.movieclub.routing.club

import kotlinx.serialization.Serializable

@Serializable
data class CreateClubRequest(
    val name: String,
)

@Serializable
data class ClubResponse(
    val id: String,
    val name: String,
)

@Serializable
data class ClubMemberResponse(
    val memberId: String,
    val name: String,
    val role: String,
    val rotationOrder: Int,
    val color: String?,
    val photoUrl: String?,
    val reviewsPublic: Boolean,
    val watchlistPublic: Boolean,
)

@Serializable
data class ClubDetailResponse(
    val id: String,
    val name: String,
    val preferredLanguages: List<String>,
    val ignoredLanguages: List<String>,
    val members: List<ClubMemberResponse>,
    val isPubliclyViewable: Boolean,
)

@Serializable
data class UpdateLanguagePreferencesRequest(
    val preferredLanguages: List<String>,
    val ignoredLanguages: List<String>,
)

@Serializable
data class AddClubMemberRequest(
    val memberId: String,
    val role: String = "MEMBER",
)

@Serializable
data class ChangeRoleRequest(
    val role: String,
)

@Serializable
data class UpdateRotationRequest(
    val memberIds: List<String>,
)

@Serializable
data class UpdateColorRequest(
    val color: String,
)

@Serializable
data class UpdatePublicVisibilityRequest(
    val isPubliclyViewable: Boolean,
)

@Serializable
data class UpdateReviewsPublicRequest(
    val reviewsPublic: Boolean,
)

@Serializable
data class UpdateWatchlistPublicRequest(
    val watchlistPublic: Boolean,
)

@Serializable
data class RatingOptionResponse(
    val id: String,
    val label: String,
    val position: Int,
    val color: String,
    val emoji: String? = null,
)

@Serializable
data class RatingScaleResponse(
    val id: String,
    val type: String,
    val options: List<RatingOptionResponse>,
)

@Serializable
data class UpdateRatingOptionRequest(
    val label: String? = null,
    val color: String? = null,
    val emoji: String? = null,
)

@Serializable
data class UpdateRatingOptionOrderRequest(
    val optionIds: List<String>,
)

@Serializable
data class CreateRatingOptionRequest(
    val label: String,
    val color: String,
    val emoji: String? = null,
)
