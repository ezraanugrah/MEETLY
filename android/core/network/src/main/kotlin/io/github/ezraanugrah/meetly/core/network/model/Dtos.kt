package io.github.ezraanugrah.meetly.core.network.model

import kotlinx.serialization.Serializable

// Wire format of the API (docs/API_SPECIFICATION.md §2). Timestamps stay ISO-8601 strings
// here; the data layer converts them.

@Serializable
data class UserDto(
    val id: String,
    val email: String,
    val displayName: String,
    val avatarUrl: String? = null,
    val hasPassword: Boolean,
    val providers: List<String> = emptyList(),
    val createdAt: String,
)

@Serializable
data class TokensDto(
    val accessToken: String,
    val accessTokenExpiresAt: String,
    val refreshToken: String,
    val refreshTokenExpiresAt: String,
)

@Serializable
data class GuestDto(val id: String, val displayName: String, val expiresAt: String)

@Serializable
data class SignedInDto(val user: UserDto, val tokens: TokensDto)

@Serializable
data class GuestSignedInDto(val guest: GuestDto, val tokens: TokensDto)

@Serializable
data class RefreshedDto(val tokens: TokensDto)

@Serializable
data class RegisterRequest(
    val email: String,
    val password: String,
    val displayName: String,
    val deviceLabel: String? = null,
)

@Serializable
data class LoginRequest(val email: String, val password: String, val deviceLabel: String? = null)

@Serializable
data class GuestRequest(val displayName: String)

@Serializable
data class RefreshRequest(val refreshToken: String)

@Serializable
data class LogoutRequest(val refreshToken: String)

@Serializable
data class ChangePasswordRequest(val currentPassword: String, val newPassword: String)

@Serializable
data class UpdateMeRequest(val displayName: String? = null)

@Serializable
data class DeleteMeRequest(val password: String? = null)

/** RFC 9457 problem details with Meetly's `code` (docs/API_SPECIFICATION.md §1). */
@Serializable
data class ProblemDto(
    val status: Int? = null,
    val code: String? = null,
    val detail: String? = null,
    val requestId: String? = null,
    val retryAfterSeconds: Long? = null,
    /** `REAUTHENTICATION_REQUIRED` on `DELETE /me`. */
    val reason: String? = null,
    val errors: List<FieldErrorDto> = emptyList(),
)

@Serializable
data class FieldErrorDto(val field: String = "", val message: String = "")

// Meetings (docs/API_SPECIFICATION.md §5–§7)

/** `kind` has no default here: defaults are not encoded (`encodeDefaults` is off). */
@Serializable
data class CreateMeetingRequest(val kind: String)

@Serializable
data class MeetingDto(
    val id: String,
    val code: String,
    val title: String,
    val myRole: String? = null,
)

@Serializable
data class JoinMeetingRequest(val code: String, val password: String? = null)

@Serializable
data class JoinMeetingOptionsDto(val muteOnEntry: Boolean = false, val allowScreenShare: Boolean = false)

/** `meeting` of a join answer: `code` and `options` only come with an admission. */
@Serializable
data class JoinMeetingDto(
    val id: String,
    val title: String,
    val code: String? = null,
    val options: JoinMeetingOptionsDto? = null,
)

@Serializable
data class MemberDto(val id: String, val role: String, val livekitIdentity: String)

@Serializable
data class LiveKitAccessDto(val url: String, val token: String, val expiresAt: String)

@Serializable
data class JoinRequestDto(val id: String, val status: String, val displayName: String = "", val expiresAt: String = "")

/** `POST /meetings/join`: `status` is `admitted` (200, with member and livekit) or `waiting` (202). */
@Serializable
data class JoinResponseDto(
    val status: String,
    val meeting: JoinMeetingDto,
    val member: MemberDto? = null,
    val livekit: LiveKitAccessDto? = null,
    val joinRequest: JoinRequestDto? = null,
    val pollAfterMs: Long? = null,
)

/** `GET /join-requests/{id}`: an admitted request also carries what is needed to connect. */
@Serializable
data class JoinRequestPollDto(
    val joinRequest: JoinRequestDto,
    val pollAfterMs: Long? = null,
    val meeting: JoinMeetingDto? = null,
    val member: MemberDto? = null,
    val livekit: LiveKitAccessDto? = null,
)
