package br.com.gabryel.movieclub.routing.auth

import kotlinx.serialization.Serializable

@Serializable
data class InviteRequest(
    val email: String,
)

@Serializable
data class InviteResponse(
    val memberId: String,
    val inviteToken: String,
)

@Serializable
data class RegisterRequest(
    val inviteToken: String,
    val name: String,
    val username: String,
    val password: String,
)

@Serializable
data class LoginRequest(
    val email: String,
    val password: String,
)

@Serializable
data class AuthResponse(
    val token: String,
    val member: MemberResponse,
)

@Serializable
data class MemberResponse(
    val id: String,
    val name: String,
    val username: String,
    val email: String,
    val isSiteAdmin: Boolean,
    val photoUrl: String?,
)
