package io.github.ezraanugrah.meetly.core.data

import io.github.ezraanugrah.meetly.core.datastore.StoredSession
import io.github.ezraanugrah.meetly.core.datastore.StoredUser
import io.github.ezraanugrah.meetly.core.model.SessionState
import io.github.ezraanugrah.meetly.core.model.User
import io.github.ezraanugrah.meetly.core.network.model.TokensDto
import io.github.ezraanugrah.meetly.core.network.model.UserDto
import java.time.Instant

internal fun UserDto.toStored() = StoredUser(
    id = id,
    email = email,
    displayName = displayName,
    avatarUrl = avatarUrl,
    hasPassword = hasPassword,
    providers = providers,
)

internal fun StoredUser.toModel() = User(
    id = id,
    email = email,
    displayName = displayName,
    avatarUrl = avatarUrl,
    hasPassword = hasPassword,
    providers = providers,
)

internal fun TokensDto.toUserSession(user: UserDto) = StoredSession(
    accessToken = accessToken,
    accessTokenExpiresAtMillis = Instant.parse(accessTokenExpiresAt).toEpochMilli(),
    refreshToken = refreshToken,
    refreshTokenExpiresAtMillis = Instant.parse(refreshTokenExpiresAt).toEpochMilli(),
    subjectType = SUBJECT_USER,
    user = user.toStored(),
)

internal fun StoredSession?.toSessionState(nowMillis: Long): SessionState {
    if (this == null) return SessionState.SignedOut
    val storedUser = user
    return when {
        // The refresh token is past its end: the server would refuse it anyway.
        refreshTokenExpiresAtMillis <= nowMillis -> SessionState.SignedOut
        subjectType == SUBJECT_GUEST -> SessionState.Guest(guestDisplayName.orEmpty())
        storedUser != null -> SessionState.SignedIn(storedUser.toModel())
        else -> SessionState.SignedOut
    }
}

internal const val SUBJECT_USER = "user"
internal const val SUBJECT_GUEST = "guest"
