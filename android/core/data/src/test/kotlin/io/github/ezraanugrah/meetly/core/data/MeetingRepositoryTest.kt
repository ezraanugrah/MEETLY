package io.github.ezraanugrah.meetly.core.data

import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.model.JoinOutcome
import io.github.ezraanugrah.meetly.core.model.MeetingCode
import io.github.ezraanugrah.meetly.core.model.MeetingRole
import io.github.ezraanugrah.meetly.core.model.WaitingStatus
import io.github.ezraanugrah.meetly.core.network.MeetlyApi
import io.github.ezraanugrah.meetly.core.network.di.NetworkModule
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Answers are shaped as in docs/API_SPECIFICATION.md §5–§7 (and the web app's checked fixtures). */
class MeetingRepositoryTest {
    private val server = MockWebServer()
    private val json = NetworkModule.provideJson()
    private lateinit var meetings: DefaultMeetingRepository
    private val code = requireNotNull(MeetingCode.parse("123 456 7890"))

    @Before
    fun setUp() {
        server.start()
        val api = NetworkModule.retrofit(OkHttpClient(), json, server.url("/v1/").toString())
            .create(MeetlyApi::class.java)
        meetings = DefaultMeetingRepository(api, json)
    }

    @After
    fun tearDown() = server.shutdown()

    @Test
    fun createsAnInstantMeeting() = runBlocking {
        server.enqueue(MockResponse().setResponseCode(201).setBody(MEETING))
        val meeting = (meetings.createInstantMeeting() as AppResult.Success).value

        assertEquals("meet_1", meeting.id)
        assertEquals("123 456 7890", meeting.code.formatted)
        assertEquals("Rina's meeting", meeting.title)
        val request = server.takeRequest()
        assertEquals("POST", request.method)
        assertEquals("/v1/meetings", request.path)
        assertEquals("""{"kind":"instant"}""", request.body.readUtf8())
    }

    @Test
    fun joinsAndGetsTheRoom() = runBlocking {
        server.enqueue(MockResponse().setBody(ADMITTED))
        val outcome = (meetings.join(code) as AppResult.Success).value

        val admission = (outcome as JoinOutcome.Admitted).admission
        assertEquals("meet_1", admission.meetingId)
        assertEquals(MeetingRole.Participant, admission.role)
        assertEquals("wss://livekit.example.test", admission.liveKitUrl)
        assertEquals("lk_token", admission.liveKitToken)
        assertTrue(admission.muteOnEntry)
        val request = server.takeRequest()
        assertEquals("/v1/meetings/join", request.path)
        assertEquals("""{"code":"1234567890"}""", request.body.readUtf8())
    }

    @Test
    fun sendsThePasswordWhenGiven() = runBlocking {
        server.enqueue(MockResponse().setBody(ADMITTED))
        meetings.join(code, password = "rahasia")
        assertEquals("""{"code":"1234567890","password":"rahasia"}""", server.takeRequest().body.readUtf8())
    }

    @Test
    fun waitsInTheWaitingRoom() = runBlocking {
        server.enqueue(MockResponse().setResponseCode(202).setBody(WAITING))
        val outcome = (meetings.join(code) as AppResult.Success).value as JoinOutcome.Waiting

        assertEquals("jr_1", outcome.requestId)
        assertEquals("meet_1", outcome.meetingId)
        assertEquals(2_000L, outcome.pollAfterMs)
    }

    @Test
    fun followsTheWaitingRequest() = runBlocking {
        server.enqueue(MockResponse().setBody("""{"joinRequest":${request("pending")},"pollAfterMs":3000}"""))
        assertEquals(WaitingStatus.StillWaiting(3_000), (meetings.pollJoinRequest("jr_1") as AppResult.Success).value)
        assertEquals("/v1/join-requests/jr_1", server.takeRequest().path)

        server.enqueue(
            MockResponse().setBody(
                """{"joinRequest":${request("admitted")},"meeting":$ADMITTED_MEETING,"member":$MEMBER,"livekit":$LIVEKIT}""",
            ),
        )
        val admitted = (meetings.pollJoinRequest("jr_1") as AppResult.Success).value
        assertEquals("lk_token", (admitted as WaitingStatus.Admitted).admission.liveKitToken)

        server.enqueue(MockResponse().setBody("""{"joinRequest":${request("denied")}}"""))
        assertEquals(WaitingStatus.Denied, (meetings.pollJoinRequest("jr_1") as AppResult.Success).value)

        server.enqueue(MockResponse().setBody("""{"joinRequest":${request("expired")}}"""))
        assertEquals(WaitingStatus.Expired, (meetings.pollJoinRequest("jr_1") as AppResult.Success).value)
    }

    @Test
    fun mapsJoinProblems() = runBlocking {
        val cases = listOf(
            problem(404, "MEETING_NOT_FOUND") to AppError.MeetingNotFound,
            problem(410, "MEETING_ENDED") to AppError.MeetingEnded,
            problem(409, "MEETING_FULL") to AppError.MeetingFull,
            problem(403, "MEETING_LOCKED") to AppError.MeetingLocked,
            problem(401, "PASSWORD_REQUIRED") to AppError.PasswordRequired,
            problem(401, "PASSWORD_INVALID") to AppError.PasswordInvalid,
            problem(403, "JOIN_DENIED") to AppError.JoinDenied,
            problem(403, "REMOVED_FROM_MEETING") to AppError.RemovedFromMeeting,
            problem(503, "LIVEKIT_UNAVAILABLE") to AppError.CallServiceUnavailable,
        )
        for ((response, error) in cases) {
            server.enqueue(response)
            assertEquals(error, (meetings.join(code) as AppResult.Failure).error)
        }
    }

    @Test
    fun anAnswerOutsideTheSpecificationIsUnexpected() = runBlocking {
        // Admitted without LiveKit details.
        server.enqueue(MockResponse().setBody("""{"status":"admitted","meeting":$ADMITTED_MEETING,"member":$MEMBER}"""))
        val error = (meetings.join(code) as AppResult.Failure).error
        assertTrue(error is AppError.Unexpected)
    }

    @Test
    fun cancelsAndEnds() = runBlocking {
        server.enqueue(MockResponse().setResponseCode(204))
        assertTrue(meetings.cancelJoinRequest("jr_1") is AppResult.Success)
        server.takeRequest().let {
            assertEquals("DELETE", it.method)
            assertEquals("/v1/join-requests/jr_1", it.path)
        }

        server.enqueue(MockResponse().setResponseCode(204))
        assertTrue(meetings.endMeeting("meet_1") is AppResult.Success)
        server.takeRequest().let {
            assertEquals("POST", it.method)
            assertEquals("/v1/meetings/meet_1/end", it.path)
        }
    }

    private fun problem(status: Int, code: String) = MockResponse()
        .setResponseCode(status)
        .setHeader("Content-Type", "application/problem+json")
        .setBody("""{"status":$status,"code":"$code","detail":"x","requestId":"r"}""")

    private fun request(status: String) =
        """{"id":"jr_1","status":"$status","displayName":"Ana","isGuest":true,"createdAt":"2026-12-07T03:00:00Z","expiresAt":"2026-12-07T03:10:00Z"}"""

    private companion object {
        const val MEETING = """{"id":"meet_1","code":"1234567890","title":"Rina's meeting","kind":"instant",
            "status":"upcoming","options":{"waitingRoomEnabled":true,"passwordSet":false,"muteOnEntry":false,
            "allowScreenShare":true,"locked":false,"maxParticipants":10},"host":{"displayName":"Rina"},"myRole":"host"}"""
        const val ADMITTED_MEETING = """{"id":"meet_1","code":"1234567890","title":"Rina's meeting",
            "options":{"muteOnEntry":true,"allowScreenShare":false}}"""
        const val MEMBER = """{"id":"mem_1","role":"participant","livekitIdentity":"m_mem_1"}"""
        const val LIVEKIT = """{"url":"wss://livekit.example.test","token":"lk_token","expiresAt":"2026-12-07T03:10:00Z"}"""
        const val ADMITTED = """{"status":"admitted","meeting":$ADMITTED_MEETING,"member":$MEMBER,"livekit":$LIVEKIT}"""
        const val WAITING = """{"status":"waiting","meeting":{"id":"meet_1","title":"Rina's meeting"},
            "joinRequest":{"id":"jr_1","status":"pending","displayName":"Ana","isGuest":true,
            "createdAt":"2026-12-07T03:00:00Z","expiresAt":"2026-12-07T03:10:00Z"},"pollAfterMs":2000}"""
    }
}
