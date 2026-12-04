package io.github.ezraanugrah.meetly.core.data

import io.github.ezraanugrah.meetly.core.datastore.SessionStore
import io.github.ezraanugrah.meetly.core.datastore.StoredSession
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.model.SessionState
import io.github.ezraanugrah.meetly.core.network.MeetlyApi
import io.github.ezraanugrah.meetly.core.network.di.NetworkModule
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class AuthRepositoryTest {
    private val server = MockWebServer()
    private val json = NetworkModule.provideJson()
    private val sessions = InMemorySessionStore()
    private val clock = Clock.fixed(Instant.parse("2026-12-04T03:00:00Z"), ZoneOffset.UTC)
    private lateinit var auth: DefaultAuthRepository
    private lateinit var account: DefaultAccountRepository

    @Before
    fun setUp() {
        server.start()
        val api = NetworkModule.retrofit(OkHttpClient(), json, server.url("/v1/").toString())
            .create(MeetlyApi::class.java)
        auth = DefaultAuthRepository(api, sessions, json, clock, deviceLabel = "Test Phone")
        account = DefaultAccountRepository(api, sessions, json)
    }

    @After
    fun tearDown() = server.shutdown()

    @Test
    fun registerStoresTheSessionAndSignsIn() = runBlocking {
        server.enqueue(MockResponse().setResponseCode(201).setBody(SIGNED_IN))
        val result = auth.register(" ana@example.test ", "kopi susu gula aren", " Ana Putri ")

        assertEquals("Ana Putri", (result as AppResult.Success).value.displayName)
        val request = server.takeRequest()
        assertEquals("/v1/auth/register", request.path)
        assertEquals(
            """{"email":"ana@example.test","password":"kopi susu gula aren","displayName":"Ana Putri","deviceLabel":"Test Phone"}""",
            request.body.readUtf8(),
        )
        assertEquals("rt_1", sessions.current()?.refreshToken)
        val state = auth.session.first()
        assertTrue(state is SessionState.SignedIn)
        assertEquals("u1", (state as SessionState.SignedIn).user.id)
    }

    @Test
    fun mapsProblemCodesToErrors() = runBlocking {
        server.enqueue(problem(401, "INVALID_CREDENTIALS"))
        assertEquals(AppError.InvalidCredentials, (auth.login("a@b.co", "x") as AppResult.Failure).error)

        server.enqueue(problem(409, "EMAIL_TAKEN"))
        assertEquals(AppError.EmailTaken, (auth.register("a@b.co", "longpassword", "A") as AppResult.Failure).error)

        server.enqueue(problem(429, "RATE_LIMITED", extra = ""","retryAfterSeconds":600"""))
        assertEquals(AppError.RateLimited(600), (auth.login("a@b.co", "x") as AppResult.Failure).error)

        server.enqueue(
            problem(
                400,
                "VALIDATION_FAILED",
                extra = ""","errors":[{"in":"body","field":"password","message":"is too common"}]""",
            ),
        )
        assertEquals(
            AppError.Validation(mapOf("password" to "is too common")),
            (auth.register("a@b.co", "password", "A") as AppResult.Failure).error,
        )

        server.enqueue(MockResponse().setResponseCode(502).setBody("<html>bad gateway</html>"))
        assertEquals(AppError.Unexpected(null, 502), (auth.login("a@b.co", "x") as AppResult.Failure).error)

        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START))
        assertEquals(AppError.Network, (auth.login("a@b.co", "x") as AppResult.Failure).error)

        assertNull(sessions.current()) // nothing stored after failures
    }

    @Test
    fun logoutClearsTheSessionEvenWhenOffline() = runBlocking {
        sessions.save(session())
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START))
        auth.logout()
        assertNull(sessions.current())
        assertEquals(SessionState.SignedOut, auth.session.first())
    }

    @Test
    fun logoutSendsTheRefreshToken() = runBlocking {
        sessions.save(session())
        server.enqueue(MockResponse().setResponseCode(204))
        auth.logout()
        val request = server.takeRequest()
        assertEquals("/v1/auth/logout", request.path)
        assertEquals("""{"refreshToken":"rt_stored"}""", request.body.readUtf8())
    }

    @Test
    fun logoutAllKeepsTheSessionIfTheServerCannotBeReached() = runBlocking {
        sessions.save(session())
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START))
        assertEquals(AppError.Network, (auth.logoutAllDevices() as AppResult.Failure).error)
        assertEquals("rt_stored", sessions.current()?.refreshToken)

        server.enqueue(MockResponse().setResponseCode(204))
        assertTrue(auth.logoutAllDevices() is AppResult.Success)
        assertNull(sessions.current())
    }

    @Test
    fun anExpiredStoredSessionCountsAsSignedOut() = runBlocking {
        sessions.save(session().copy(refreshTokenExpiresAtMillis = clock.millis() - 1))
        assertEquals(SessionState.SignedOut, auth.session.first())
    }

    @Test
    fun profileRefreshUpdatesTheStoredUserAndAnEndedSessionSignsOut() = runBlocking {
        sessions.save(session())
        server.enqueue(MockResponse().setBody(USER.replace("Ana Putri", "Ana P.")))
        assertEquals("Ana P.", (account.refreshProfile() as AppResult.Success).value.displayName)
        assertEquals("Ana P.", sessions.current()?.user?.displayName)

        server.enqueue(problem(401, "UNAUTHENTICATED"))
        assertEquals(AppError.Unauthenticated, (account.refreshProfile() as AppResult.Failure).error)
        assertNull(sessions.current())
    }

    @Test
    fun deleteAccountClearsTheSessionOnlyWhenTheServerDeletedIt() = runBlocking {
        sessions.save(session())
        server.enqueue(problem(403, "FORBIDDEN", extra = ""","reason":"REAUTHENTICATION_REQUIRED""""))
        assertEquals(AppError.ReauthenticationRequired, (account.deleteAccount(null) as AppResult.Failure).error)
        assertEquals("rt_stored", sessions.current()?.refreshToken)

        server.enqueue(MockResponse().setResponseCode(204))
        assertTrue(account.deleteAccount("kopi susu gula aren") is AppResult.Success)
        server.takeRequest()
        assertEquals("""{"password":"kopi susu gula aren"}""", server.takeRequest().body.readUtf8())
        assertNull(sessions.current())
    }

    private fun session() = StoredSession(
        accessToken = "a_stored",
        accessTokenExpiresAtMillis = clock.millis() + 60_000,
        refreshToken = "rt_stored",
        refreshTokenExpiresAtMillis = clock.millis() + 86_400_000,
        subjectType = "user",
        user = io.github.ezraanugrah.meetly.core.datastore.StoredUser("u1", "ana@example.test", "Ana Putri", null, true),
    )

    private fun problem(status: Int, code: String, extra: String = "") = MockResponse()
        .setResponseCode(status)
        .setHeader("Content-Type", "application/problem+json")
        .setBody("""{"status":$status,"code":"$code","detail":"x","requestId":"r"$extra}""")

    private class InMemorySessionStore : SessionStore {
        private val state = MutableStateFlow<StoredSession?>(null)
        override val session: Flow<StoredSession?> = state

        override suspend fun current(): StoredSession? = state.value

        override suspend fun save(session: StoredSession) {
            state.value = session
        }

        override suspend fun update(transform: (StoredSession) -> StoredSession) {
            state.value = state.value?.let(transform)
        }

        override suspend fun clear() {
            state.value = null
        }
    }

    private companion object {
        const val USER = """{"id":"u1","email":"ana@example.test","displayName":"Ana Putri","avatarUrl":null,
            "hasPassword":true,"providers":[],"createdAt":"2026-12-04T03:00:00Z"}"""
        const val SIGNED_IN = """{"user":$USER,"tokens":{"accessToken":"a_1","accessTokenExpiresAt":"2026-12-04T03:15:00Z",
            "refreshToken":"rt_1","refreshTokenExpiresAt":"2027-01-03T03:00:00Z"}}"""
    }
}
