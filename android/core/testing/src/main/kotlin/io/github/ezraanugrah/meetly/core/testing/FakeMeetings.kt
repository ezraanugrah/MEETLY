package io.github.ezraanugrah.meetly.core.testing

import io.github.ezraanugrah.meetly.core.domain.AudioOutput
import io.github.ezraanugrah.meetly.core.domain.AudioRoute
import io.github.ezraanugrah.meetly.core.domain.CallState
import io.github.ezraanugrah.meetly.core.domain.EndReason
import io.github.ezraanugrah.meetly.core.domain.MeetingRepository
import io.github.ezraanugrah.meetly.core.domain.MeetingSession
import io.github.ezraanugrah.meetly.core.domain.ParticipantState
import io.github.ezraanugrah.meetly.core.domain.VideoHandle
import io.github.ezraanugrah.meetly.core.model.Admission
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.model.JoinOutcome
import io.github.ezraanugrah.meetly.core.model.Meeting
import io.github.ezraanugrah.meetly.core.model.MeetingCode
import io.github.ezraanugrah.meetly.core.model.MeetingRole
import io.github.ezraanugrah.meetly.core.model.WaitingStatus
import kotlinx.coroutines.flow.MutableStateFlow

val sampleCode: MeetingCode = requireNotNull(MeetingCode.parse("1234567890"))

fun sampleAdmission(role: MeetingRole = MeetingRole.Host, muteOnEntry: Boolean = false) = Admission(
    meetingId = "meeting-1",
    code = sampleCode,
    title = "Rina's meeting",
    muteOnEntry = muteOnEntry,
    role = role,
    liveKitUrl = "wss://livekit.example.test",
    liveKitToken = "token",
)

/**
 * In-memory [MeetingRepository]. [joinAnswers] and [pollAnswers] are used in order (the last
 * one repeats); [nextError] makes the next call fail.
 */
class FakeMeetingRepository : MeetingRepository {
    var nextError: AppError? = null
    val calls = mutableListOf<String>()
    var joinAnswers: MutableList<AppResult<JoinOutcome>> =
        mutableListOf(AppResult.Success(JoinOutcome.Admitted(sampleAdmission())))
    var pollAnswers: MutableList<AppResult<WaitingStatus>> =
        mutableListOf(AppResult.Success(WaitingStatus.StillWaiting(pollAfterMs = 2_000)))

    override suspend fun createInstantMeeting(): AppResult<Meeting> {
        calls += "create"
        return failOr { Meeting(id = "meeting-1", code = sampleCode, title = "Rina's meeting") }
    }

    override suspend fun join(code: MeetingCode, password: String?): AppResult<JoinOutcome> {
        calls += "join:${code.digits}:${password.orEmpty()}"
        nextError?.let { nextError = null; return AppResult.Failure(it) }
        return next(joinAnswers)
    }

    override suspend fun pollJoinRequest(requestId: String): AppResult<WaitingStatus> {
        calls += "poll:$requestId"
        nextError?.let { nextError = null; return AppResult.Failure(it) }
        return next(pollAnswers)
    }

    override suspend fun cancelJoinRequest(requestId: String): AppResult<Unit> {
        calls += "cancel:$requestId"
        return failOr { }
    }

    override suspend fun endMeeting(meetingId: String): AppResult<Unit> {
        calls += "end:$meetingId"
        return failOr { }
    }

    private fun <T> next(answers: MutableList<T>): T = if (answers.size > 1) answers.removeAt(0) else answers.first()

    private fun <T> failOr(value: () -> T): AppResult<T> {
        nextError?.let { nextError = null; return AppResult.Failure(it) }
        return AppResult.Success(value())
    }
}

/** A video handle that draws nothing: tests and previews only. */
data class FakeVideo(override val key: String) : VideoHandle

/**
 * [MeetingSession] for unit tests and Compose previews only (ADR 010): never shipped, never a
 * working call. Tests drive it through [state], [participants] and the recorded [calls].
 */
class FakeMeetingSession : MeetingSession {
    override val state = MutableStateFlow<CallState>(CallState.Idle)
    override val participants = MutableStateFlow<List<ParticipantState>>(emptyList())
    override val activeSpeakerId = MutableStateFlow<String?>(null)
    override val audioRoute = MutableStateFlow(
        AudioRoute(available = listOf(AudioOutput.Speaker, AudioOutput.Earpiece), selected = AudioOutput.Speaker),
    )
    override val preview = MutableStateFlow<VideoHandle?>(null)
    val calls = mutableListOf<String>()

    /** What [connect] ends in; [CallState.Connected] by default. */
    var connectResult: CallState = CallState.Connected

    /** Whether the permissions are granted, as the real session would find. */
    var microphoneAllowed = true
    var cameraAllowed = true

    override fun startPreview() {
        calls += "startPreview"
        if (cameraAllowed) preview.value = FakeVideo("preview")
    }

    override fun stopPreview() {
        calls += "stopPreview"
        preview.value = null
    }

    override suspend fun connect(url: String, token: String, microphoneOn: Boolean, cameraOn: Boolean) {
        calls += "connect:$url:mic=$microphoneOn:cam=$cameraOn"
        preview.value = null
        state.value = connectResult
        if (connectResult == CallState.Connected) {
            participants.value = listOf(
                localParticipant(microphoneOn = microphoneOn && microphoneAllowed, cameraOn = cameraOn && cameraAllowed),
            )
        }
    }

    override suspend fun setMicrophoneOn(on: Boolean): Boolean {
        calls += "mic:$on"
        val reached = on && microphoneAllowed
        updateLocal { it.copy(microphoneOn = reached) }
        return reached
    }

    override suspend fun setCameraOn(on: Boolean): Boolean {
        calls += "camera:$on"
        val reached = on && cameraAllowed
        updateLocal { it.copy(cameraOn = reached, video = if (reached) FakeVideo("local") else null) }
        return reached
    }

    override fun switchCamera() {
        calls += "switchCamera"
    }

    override fun selectAudioOutput(output: AudioOutput) {
        calls += "audio:$output"
        audioRoute.value = audioRoute.value.copy(selected = output)
    }

    override fun leave() {
        calls += "leave"
        state.value = CallState.Ended(EndReason.Left)
        participants.value = emptyList()
    }

    private fun updateLocal(change: (ParticipantState) -> ParticipantState) {
        participants.value = participants.value.map { if (it.isLocal) change(it) else it }
    }
}

fun localParticipant(microphoneOn: Boolean = true, cameraOn: Boolean = true) = ParticipantState(
    id = "m_local",
    name = "Rina Kartika",
    role = MeetingRole.Host,
    isGuest = false,
    isLocal = true,
    microphoneOn = microphoneOn,
    cameraOn = cameraOn,
    speaking = false,
    video = if (cameraOn) FakeVideo("local") else null,
)

fun remoteParticipant(index: Int, cameraOn: Boolean = true, speaking: Boolean = false) = ParticipantState(
    id = "m_remote$index",
    name = "Guest $index",
    role = MeetingRole.Participant,
    isGuest = true,
    isLocal = false,
    microphoneOn = true,
    cameraOn = cameraOn,
    speaking = speaking,
    video = if (cameraOn) FakeVideo("remote$index") else null,
)
