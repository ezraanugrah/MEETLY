package io.github.ezraanugrah.meetly.core.datastore

import kotlinx.serialization.Serializable

/** The session kept on the device, encrypted. `null` fields mean "not signed in". */
@Serializable
data class StoredSession(
    val accessToken: String,
    val accessTokenExpiresAtMillis: Long,
    val refreshToken: String,
    val refreshTokenExpiresAtMillis: Long,
    /** `user` or `guest`. */
    val subjectType: String,
    /** Profile snapshot, so Home shows the name before the network answers. */
    val user: StoredUser? = null,
    val guestDisplayName: String? = null,
)

@Serializable
data class StoredUser(
    val id: String,
    val email: String,
    val displayName: String,
    val avatarUrl: String? = null,
    val hasPassword: Boolean,
    val providers: List<String> = emptyList(),
)

/** File content: an optional session (DataStore needs a non-null default). */
@Serializable
data class SessionFile(val session: StoredSession? = null)
