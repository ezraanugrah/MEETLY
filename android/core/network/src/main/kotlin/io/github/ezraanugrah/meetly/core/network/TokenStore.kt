package io.github.ezraanugrah.meetly.core.network

/** The tokens of the current session. */
data class AuthTokens(
    val accessToken: String,
    val accessTokenExpiresAtMillis: Long,
    val refreshToken: String,
    val refreshTokenExpiresAtMillis: Long,
)

/**
 * Where the network layer reads and writes the session's tokens. Implemented by the data
 * layer on top of the encrypted session store, so this module knows nothing about storage.
 */
interface TokenStore {
    suspend fun current(): AuthTokens?

    /** Replaces the tokens of the current session after a refresh. */
    suspend fun update(tokens: AuthTokens)

    /** The session ended on the server: forget it (the app returns to sign-in). */
    suspend fun clear()
}
