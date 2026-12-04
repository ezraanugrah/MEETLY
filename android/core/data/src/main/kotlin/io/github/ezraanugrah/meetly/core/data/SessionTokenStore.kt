package io.github.ezraanugrah.meetly.core.data

import io.github.ezraanugrah.meetly.core.datastore.SessionStore
import io.github.ezraanugrah.meetly.core.network.AuthTokens
import io.github.ezraanugrah.meetly.core.network.TokenStore
import javax.inject.Inject

/** Gives the network layer the tokens of the encrypted session. */
class SessionTokenStore @Inject constructor(private val sessions: SessionStore) : TokenStore {
    override suspend fun current(): AuthTokens? = sessions.current()?.let {
        AuthTokens(
            accessToken = it.accessToken,
            accessTokenExpiresAtMillis = it.accessTokenExpiresAtMillis,
            refreshToken = it.refreshToken,
            refreshTokenExpiresAtMillis = it.refreshTokenExpiresAtMillis,
        )
    }

    override suspend fun update(tokens: AuthTokens) {
        sessions.update {
            it.copy(
                accessToken = tokens.accessToken,
                accessTokenExpiresAtMillis = tokens.accessTokenExpiresAtMillis,
                refreshToken = tokens.refreshToken,
                refreshTokenExpiresAtMillis = tokens.refreshTokenExpiresAtMillis,
            )
        }
    }

    override suspend fun clear() = sessions.clear()
}
