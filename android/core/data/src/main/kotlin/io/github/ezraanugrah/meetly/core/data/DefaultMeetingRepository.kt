package io.github.ezraanugrah.meetly.core.data

import io.github.ezraanugrah.meetly.core.domain.MeetingRepository
import io.github.ezraanugrah.meetly.core.model.Admission
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.model.JoinOutcome
import io.github.ezraanugrah.meetly.core.model.Meeting
import io.github.ezraanugrah.meetly.core.model.MeetingCode
import io.github.ezraanugrah.meetly.core.model.MeetingRole
import io.github.ezraanugrah.meetly.core.model.WaitingStatus
import io.github.ezraanugrah.meetly.core.network.MeetlyApi
import io.github.ezraanugrah.meetly.core.network.model.CreateMeetingRequest
import io.github.ezraanugrah.meetly.core.network.model.JoinMeetingDto
import io.github.ezraanugrah.meetly.core.network.model.JoinMeetingRequest
import io.github.ezraanugrah.meetly.core.network.model.LiveKitAccessDto
import io.github.ezraanugrah.meetly.core.network.model.MemberDto
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DefaultMeetingRepository @Inject constructor(
    private val api: MeetlyApi,
    private val json: Json,
) : MeetingRepository {
    override suspend fun createInstantMeeting(): AppResult<Meeting> = call {
        val dto = api.createMeeting(CreateMeetingRequest(kind = "instant"))
        Meeting(id = dto.id, code = dto.code.toMeetingCode(), title = dto.title)
    }

    override suspend fun join(code: MeetingCode, password: String?): AppResult<JoinOutcome> = call {
        val dto = api.joinMeeting(JoinMeetingRequest(code = code.digits, password = password?.takeIf { it.isNotEmpty() }))
        when (dto.status) {
            "admitted" -> JoinOutcome.Admitted(admission(dto.meeting, dto.member, dto.livekit))
            "waiting" -> {
                val request = dto.joinRequest ?: throw MalformedAnswer()
                JoinOutcome.Waiting(
                    meetingId = dto.meeting.id,
                    title = dto.meeting.title,
                    requestId = request.id,
                    pollAfterMs = dto.pollAfterMs ?: DEFAULT_POLL_MS,
                )
            }
            else -> throw MalformedAnswer()
        }
    }

    override suspend fun pollJoinRequest(requestId: String): AppResult<WaitingStatus> = call {
        val dto = api.pollJoinRequest(requestId)
        when (dto.joinRequest.status) {
            "pending" -> WaitingStatus.StillWaiting(dto.pollAfterMs ?: DEFAULT_POLL_MS)
            "admitted" -> WaitingStatus.Admitted(admission(dto.meeting ?: throw MalformedAnswer(), dto.member, dto.livekit))
            "denied" -> WaitingStatus.Denied
            else -> WaitingStatus.Expired
        }
    }

    override suspend fun cancelJoinRequest(requestId: String): AppResult<Unit> =
        apiCall(json) { api.cancelJoinRequest(requestId) }

    override suspend fun endMeeting(meetingId: String): AppResult<Unit> =
        apiCall(json) { api.endMeeting(meetingId) }

    private fun admission(meeting: JoinMeetingDto, member: MemberDto?, livekit: LiveKitAccessDto?): Admission {
        if (member == null || livekit == null) throw MalformedAnswer()
        return Admission(
            meetingId = meeting.id,
            code = (meeting.code ?: throw MalformedAnswer()).toMeetingCode(),
            title = meeting.title,
            muteOnEntry = meeting.options?.muteOnEntry ?: false,
            role = roleOf(member.role),
            liveKitUrl = livekit.url,
            liveKitToken = livekit.token,
        )
    }

    private fun String.toMeetingCode(): MeetingCode = MeetingCode.parse(this) ?: throw MalformedAnswer()

    private fun roleOf(role: String): MeetingRole = when (role) {
        "host" -> MeetingRole.Host
        "cohost" -> MeetingRole.Cohost
        else -> MeetingRole.Participant
    }

    /** Like [apiCall]; an answer that does not match the API specification is unexpected. */
    private suspend fun <T> call(block: suspend () -> T): AppResult<T> = try {
        apiCall(json, block)
    } catch (_: MalformedAnswer) {
        AppResult.Failure(AppError.Unexpected(code = null, status = null))
    }

    private class MalformedAnswer : RuntimeException("The answer does not match the API specification")

    private companion object {
        /** API §7: poll every 2 s unless the server says otherwise. */
        const val DEFAULT_POLL_MS = 2_000L
    }
}
