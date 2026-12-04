package io.github.ezraanugrah.meetly.core.network

import io.github.ezraanugrah.meetly.core.network.di.NetworkModule
import io.github.ezraanugrah.meetly.core.network.model.ChangePasswordRequest
import io.github.ezraanugrah.meetly.core.network.model.LoginRequest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import retrofit2.HttpException
import java.util.concurrent.atomic.AtomicInteger

class TokenAuthenticatorTest {
    private val server = MockWebServer()
    private val json = NetworkModule.provideJson()
    private val store = FakeTokenStore(tokens("access-1", "refresh-1"))
    private val refreshCalls = AtomicInteger()
    private lateinit var api: MeetlyApi

    /** Valid access token on the server; requests with any other token get 401. */
    @Volatile private var validAccess = "access-1"

    @Volatile private var refreshStatus = 200

    @Before
    fun setUp() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse = when (request.path) {
                "/v1/auth/refresh" -> {
                    val n = refreshCalls.incrementAndGet()
                    Thread.sleep(50) // let parallel requests pile up behind the lock
                    if (refreshStatus != 200) {
                        problem(refreshStatus, "UNAUTHENTICATED")
                    } else {
                        validAccess = "access-${n + 1}"
                        MockResponse().setBody(
                            """{"tokens":{"accessToken":"$validAccess","accessTokenExpiresAt":"2026-12-04T03:15:00Z",
                               "refreshToken":"refresh-${n + 1}","refreshTokenExpiresAt":"2027-01-03T03:00:00Z"}}""",
                        )
                    }
                }
                "/v1/auth/login" -> MockResponse().setBody(SIGNED_IN)
                // A wrong current password: 401 without a Bearer challenge.
                "/v1/auth/password/change" -> MockResponse()
                    .setResponseCode(401)
                    .setHeader("Content-Type", "application/problem+json")
                    .setBody("""{"status":401,"code":"INVALID_CREDENTIALS","detail":"x","requestId":"r"}""")
                "/v1/me" ->
                    if (request.getHeader("Authorization") == "Bearer $validAccess") {
                        MockResponse().setBody(USER)
                    } else {
                        problem(401, "UNAUTHENTICATED")
                    }
                else -> MockResponse().setResponseCode(404)
            }
        }
        server.start()
        val baseUrl = server.url("/v1/").toString()
        val plain = OkHttpClient()
        val refreshApi = NetworkModule.retrofit(plain, json, baseUrl).create(RefreshApi::class.java)
        val client = plain.newBuilder()
            .addInterceptor(AuthInterceptor(store))
            .authenticator(TokenAuthenticator(store, refreshApi))
            .build()
        api = NetworkModule.retrofit(client, json, baseUrl).create(MeetlyApi::class.java)
    }

    @After
    fun tearDown() = server.shutdown()

    @Test
    fun addsTheAccessTokenToProtectedCallsOnly() = runBlocking {
        api.me()
        assertEquals("Bearer access-1", server.takeRequest().getHeader("Authorization"))
        api.login(LoginRequest("ana@example.test", "secret password"))
        assertNull(server.takeRequest().getHeader("Authorization"))
    }

    @Test
    fun refreshesOnceAndRetriesWhenTheAccessTokenExpired() = runBlocking {
        validAccess = "server-rotated" // our access-1 is now rejected
        refreshStatus = 200
        val user = api.me()
        assertEquals("Ana Putri", user.displayName)
        assertEquals(1, refreshCalls.get())
        assertEquals("refresh-2", store.current()?.refreshToken)
        assertEquals("access-2", store.current()?.accessToken)
    }

    @Test
    fun parallelRequestsShareOneRefresh() = runBlocking {
        validAccess = "server-rotated"
        // More than OkHttp's 5 requests per host: the refresh must not wait for a dispatcher slot.
        val results = withTimeout(20_000) {
            (1..8).map { async(Dispatchers.IO) { api.me() } }.awaitAll()
        }
        assertEquals(8, results.size)
        assertEquals(1, refreshCalls.get())
    }

    @Test
    fun clearsTheSessionWhenTheServerRefusesTheRefreshToken() = runBlocking {
        validAccess = "server-rotated"
        refreshStatus = 401
        try {
            api.me()
            fail("expected 401")
        } catch (error: HttpException) {
            assertEquals(401, error.code())
        }
        assertNull(store.current())
    }

    @Test
    fun keepsTheSessionWhenTheRefreshFailsForAnotherReason() = runBlocking {
        validAccess = "server-rotated"
        refreshStatus = 503
        try {
            api.me()
            fail("expected 401")
        } catch (error: HttpException) {
            assertEquals(401, error.code())
        }
        assertEquals("refresh-1", store.current()?.refreshToken)
    }

    @Test
    fun aWrongPasswordIsNotATokenProblem() = runBlocking {
        try {
            api.changePassword(ChangePasswordRequest("wrong password", "new long password"))
            fail("expected 401")
        } catch (error: HttpException) {
            assertEquals("INVALID_CREDENTIALS", error.problem(json)?.code)
        }
        assertEquals(0, refreshCalls.get())
        assertEquals("refresh-1", store.current()?.refreshToken)
    }

    @Test
    fun parsesProblemDetails() = runBlocking {
        store.clear()
        try {
            api.me()
            fail("expected 401")
        } catch (error: HttpException) {
            val problem = error.problem(json)
            assertEquals("UNAUTHENTICATED", problem?.code)
            assertTrue(refreshCalls.get() == 0) // no token, nothing to refresh
        }
    }

    private fun problem(status: Int, code: String) = MockResponse()
        .setResponseCode(status)
        .setHeader("Content-Type", "application/problem+json")
        .apply { if (status == 401) setHeader("WWW-Authenticate", "Bearer") }
        .setBody("""{"status":$status,"code":"$code","detail":"x","requestId":"r"}""")

    private class FakeTokenStore(initial: AuthTokens?) : TokenStore {
        private val mutex = Mutex()
        private var tokens = initial

        override suspend fun current(): AuthTokens? = mutex.withLock { tokens }

        override suspend fun update(tokens: AuthTokens) = mutex.withLock { this.tokens = tokens }

        override suspend fun clear() = mutex.withLock { tokens = null }
    }

    private companion object {
        fun tokens(access: String, refresh: String) = AuthTokens(access, 0, refresh, Long.MAX_VALUE)

        const val USER = """{"id":"u1","email":"ana@example.test","displayName":"Ana Putri","avatarUrl":null,
            "hasPassword":true,"providers":[],"createdAt":"2026-12-04T03:00:00Z","futureField":1}"""
        const val SIGNED_IN = """{"user":$USER,"tokens":{"accessToken":"a","accessTokenExpiresAt":"2026-12-04T03:15:00Z",
            "refreshToken":"r","refreshTokenExpiresAt":"2027-01-03T03:00:00Z"}}"""
    }
}
