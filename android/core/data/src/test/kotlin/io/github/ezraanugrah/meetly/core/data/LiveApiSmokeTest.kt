package io.github.ezraanugrah.meetly.core.data

import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.model.SessionState
import io.github.ezraanugrah.meetly.core.network.AuthInterceptor
import io.github.ezraanugrah.meetly.core.network.MeetlyApi
import io.github.ezraanugrah.meetly.core.network.RefreshApi
import io.github.ezraanugrah.meetly.core.network.TokenAuthenticator
import io.github.ezraanugrah.meetly.core.network.di.NetworkModule
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.time.Clock
import java.util.UUID

/**
 * End-to-end check of the app's account stack (repositories, interceptor, token refresh) against
 * a real Meetly API. Skipped unless a base URL is given, so CI and normal runs never touch a server:
 *
 *     ./gradlew :core:data:testDebugUnitTest --tests '*LiveApiSmokeTest' \
 *         -Pmeetly.liveApiUrl=http://localhost:3000/v1/
 *
 * It creates a throwaway account (`smoke-<random>@example.test`) and deletes it at the end.
 */
class LiveApiSmokeTest {
    private val baseUrl: String? = System.getProperty("meetly.liveApiUrl")?.takeIf { it.isNotBlank() }

    @Test
    fun fullAccountLifecycle() = runBlocking {
        assumeTrue("set -Pmeetly.liveApiUrl to run", baseUrl != null)
        val url = requireNotNull(baseUrl)
        val json = NetworkModule.provideJson()
        val sessions = InMemorySessionStore()
        val tokens = SessionTokenStore(sessions)
        val plain = NetworkModule.providePlainClient()
        val refreshApi = NetworkModule.retrofit(plain, json, url).create(RefreshApi::class.java)
        val client = plain.newBuilder()
            .addInterceptor(AuthInterceptor(tokens))
            .authenticator(TokenAuthenticator(tokens, refreshApi))
            .build()
        val api = NetworkModule.retrofit(client, json, url).create(MeetlyApi::class.java)
        val auth = DefaultAuthRepository(api, sessions, json, Clock.systemUTC(), deviceLabel = "Smoke test (JVM)")
        val account = DefaultAccountRepository(api, sessions, json)

        val email = "smoke-${UUID.randomUUID().toString().take(8)}@example.test"
        val password = "kopi susu gula aren"
        val newPassword = "teh manis hangat sekali"

        // Register signs in and stores the session.
        val registered = auth.register(email, password, "Smoke Test")
        assertTrue("register: $registered", registered is AppResult.Success)
        assertTrue(auth.session.first() is SessionState.SignedIn)

        // A rejected access token is refreshed once, transparently.
        val refreshBefore = sessions.current()?.refreshToken
        sessions.update { it.copy(accessToken = "expired-or-invalid") }
        val profile = account.refreshProfile()
        assertEquals("Smoke Test", (profile as AppResult.Success).value.displayName)
        assertNotEquals(refreshBefore, sessions.current()?.refreshToken)

        // Profile name.
        val renamed = account.updateDisplayName("Smoke Tester")
        assertEquals("Smoke Tester", (renamed as AppResult.Success).value.displayName)
        assertEquals("Smoke Tester", sessions.current()?.user?.displayName)

        // A wrong current password is an answer, not a token problem: no refresh happens.
        val refreshBeforeWrong = sessions.current()?.refreshToken
        assertEquals(
            AppError.InvalidCredentials,
            (account.changePassword("wrong password", newPassword) as AppResult.Failure).error,
        )
        assertEquals(refreshBeforeWrong, sessions.current()?.refreshToken)
        assertTrue(account.changePassword(password, newPassword) is AppResult.Success)

        // Sign out, then back in with the new password; the old one no longer works.
        auth.logout()
        assertEquals(SessionState.SignedOut, auth.session.first())
        assertEquals(AppError.InvalidCredentials, (auth.login(email, password) as AppResult.Failure).error)
        assertTrue(auth.login(email, newPassword) is AppResult.Success)

        // Delete the account: wrong password refused, right one deletes and signs out.
        assertEquals(AppError.InvalidCredentials, (account.deleteAccount("wrong") as AppResult.Failure).error)
        assertTrue(account.deleteAccount(newPassword) is AppResult.Success)
        assertNull(sessions.current())
        assertEquals(AppError.InvalidCredentials, (auth.login(email, newPassword) as AppResult.Failure).error)
    }
}
