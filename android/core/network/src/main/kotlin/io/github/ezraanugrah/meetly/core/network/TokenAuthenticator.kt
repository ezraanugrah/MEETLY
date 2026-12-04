package io.github.ezraanugrah.meetly.core.network

import io.github.ezraanugrah.meetly.core.network.model.RefreshRequest
import kotlinx.coroutines.runBlocking
import okhttp3.Authenticator
import okhttp3.Request
import okhttp3.Response
import okhttp3.Route
import java.io.IOException
import java.time.Instant
import javax.inject.Inject

/**
 * On `401` from a protected endpoint: refreshes the session once and retries the request.
 *
 * - Only a `401` with `WWW-Authenticate: Bearer` means the access token was refused
 *   (docs/API_SPECIFICATION.md §1). Other `401`s, such as a wrong current password on
 *   `POST /auth/password/change`, are answers for the caller and never trigger a refresh.
 * - Refreshes are serialised: parallel `401`s share one refresh, because the server treats
 *   two uses of the same refresh token as theft and ends the session (docs/SECURITY.md §3).
 * - If the server refuses the refresh token, the session is over: it is cleared and the
 *   request fails, so the app returns to sign-in (FR-AUTH-04).
 * - A network error keeps the session; the request fails and can be retried later.
 */
class TokenAuthenticator @Inject constructor(
    private val tokenStore: TokenStore,
    private val refreshApi: RefreshApi,
) : Authenticator {
    private val lock = Any()

    override fun authenticate(route: Route?, response: Response): Request? {
        val request = response.request
        if (request.isPublicEndpoint()) return null
        if (!response.isBearerChallenge()) return null
        val sentToken = request.header(AUTHORIZATION)?.removePrefix("Bearer ") ?: return null
        if (response.priorResponse != null) return null // already retried once

        synchronized(lock) {
            val current = runBlocking { tokenStore.current() } ?: return null
            if (current.accessToken != sentToken) {
                // Another request refreshed while this one waited.
                return request.withAccessToken(current.accessToken)
            }
            val reply = try {
                refreshApi.refresh(RefreshRequest(current.refreshToken)).execute()
            } catch (_: IOException) {
                return null
            } catch (_: RuntimeException) {
                return null // unreadable response
            }
            if (reply.code() == 401) {
                runBlocking { tokenStore.clear() }
                return null
            }
            val refreshed = reply.body()?.tokens ?: return null
            val tokens = AuthTokens(
                accessToken = refreshed.accessToken,
                accessTokenExpiresAtMillis = Instant.parse(refreshed.accessTokenExpiresAt).toEpochMilli(),
                refreshToken = refreshed.refreshToken,
                refreshTokenExpiresAtMillis = Instant.parse(refreshed.refreshTokenExpiresAt).toEpochMilli(),
            )
            runBlocking { tokenStore.update(tokens) }
            return request.withAccessToken(tokens.accessToken)
        }
    }
}

private fun Response.isBearerChallenge(): Boolean =
    headers("WWW-Authenticate").any { it.trimStart().startsWith("Bearer", ignoreCase = true) }
