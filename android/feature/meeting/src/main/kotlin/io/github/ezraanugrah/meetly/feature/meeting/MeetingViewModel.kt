package io.github.ezraanugrah.meetly.feature.meeting

import androidx.compose.foundation.text.input.TextFieldState
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.ezraanugrah.meetly.core.domain.AudioOutput
import io.github.ezraanugrah.meetly.core.domain.CallState
import io.github.ezraanugrah.meetly.core.domain.EndReason
import io.github.ezraanugrah.meetly.core.domain.MeetingRepository
import io.github.ezraanugrah.meetly.core.domain.MeetingSession
import io.github.ezraanugrah.meetly.core.model.Admission
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.model.JoinOutcome
import io.github.ezraanugrah.meetly.core.model.MeetingCode
import io.github.ezraanugrah.meetly.core.model.MeetingRole
import io.github.ezraanugrah.meetly.core.model.WaitingStatus
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.Clock
import javax.inject.Inject

/**
 * One meeting from New Meeting or Join to after it: pre-join, waiting room, the room and the
 * page after (task 4.3–4.5). The call itself is [MeetingSession]; this class only decides what
 * to show and what to ask the API. The navigation argument `code` is the meeting ID; without
 * it a new instant meeting is created first.
 */
@HiltViewModel
class MeetingViewModel @Inject constructor(
    savedStateHandle: SavedStateHandle,
    private val meetings: MeetingRepository,
    private val session: MeetingSession,
    private val clock: Clock,
) : ViewModel() {
    val password = TextFieldState()

    private val initialCode: MeetingCode? = savedStateHandle.get<String>(CODE_ARG)?.let(MeetingCode::parse)
    private val state = MutableStateFlow(
        MeetingUiState(
            stage = if (initialCode == null) MeetingStage.Creating else MeetingStage.PreJoin,
            code = initialCode,
        ),
    )
    val uiState: StateFlow<MeetingUiState> = state.asStateFlow()

    private var waitJob: Job? = null
    private var waitingRequestId: String? = null

    init {
        if (initialCode == null) create()
        viewModelScope.launch { session.preview.collect { video -> state.update { it.copy(preview = video) } } }
        viewModelScope.launch { session.audioRoute.collect { route -> state.update { it.copy(audioRoute = route) } } }
        viewModelScope.launch {
            session.activeSpeakerId.collect { id ->
                if (id != null) state.update { it.copy(featuredSpeakerId = id) }
            }
        }
        viewModelScope.launch {
            session.participants.collect { people ->
                state.update { current ->
                    if (current.stage != MeetingStage.InRoom) return@update current
                    val local = people.firstOrNull { it.isLocal }
                    current.copy(
                        participants = people,
                        microphoneOn = local?.microphoneOn ?: current.microphoneOn,
                        cameraOn = local?.cameraOn ?: current.cameraOn,
                        pinnedId = current.pinnedId?.takeIf { pinned -> people.any { it.id == pinned } },
                    )
                }
            }
        }
        viewModelScope.launch { session.state.collect(::onCallState) }
    }

    fun retryCreate() = create()

    /** Answer of the camera and microphone permission dialog (pre-join). */
    fun onPermissions(cameraAllowed: Boolean, microphoneAllowed: Boolean) {
        state.update {
            it.copy(
                cameraAllowed = cameraAllowed,
                microphoneAllowed = microphoneAllowed,
                cameraOn = it.cameraOn && cameraAllowed,
                microphoneOn = it.microphoneOn && microphoneAllowed,
            )
        }
        updatePreview()
    }

    fun setMicrophoneChoice(on: Boolean) = state.update { it.copy(microphoneOn = on && it.microphoneAllowed == true) }

    fun setCameraChoice(on: Boolean) {
        state.update { it.copy(cameraOn = on && it.cameraAllowed == true) }
        updatePreview()
    }

    /** The pre-join screen is shown or hidden (the preview only runs while it is). */
    fun onPreJoinVisible(visible: Boolean) {
        if (visible) updatePreview() else session.stopPreview()
    }

    fun join() {
        val current = state.value
        val code = current.code ?: return
        if (current.joining) return
        state.update { it.copy(joining = true, error = null) }
        viewModelScope.launch {
            val typed = password.text.toString().trim().takeIf { it.isNotEmpty() }
            when (val result = meetings.join(code, typed)) {
                is AppResult.Success -> when (val outcome = result.value) {
                    is JoinOutcome.Admitted -> enter(outcome.admission)
                    is JoinOutcome.Waiting -> waitForHost(outcome)
                }
                is AppResult.Failure -> onJoinFailed(result.error)
            }
        }
    }

    fun cancelWaiting() {
        waitJob?.cancel()
        waitJob = null
        waitingRequestId?.let { id -> viewModelScope.launch { meetings.cancelJoinRequest(id) } }
        waitingRequestId = null
        state.update { it.copy(stage = MeetingStage.PreJoin) }
        updatePreview()
    }

    /** Back to the pre-join page after being turned away, to ask again. */
    fun askAgain() {
        state.update { it.copy(stage = MeetingStage.PreJoin, error = null) }
        updatePreview()
    }

    fun toggleMicrophone() {
        val local = state.value.local ?: return
        viewModelScope.launch { session.setMicrophoneOn(!local.microphoneOn) }
    }

    fun toggleCamera() {
        val local = state.value.local ?: return
        viewModelScope.launch { session.setCameraOn(!local.cameraOn) }
    }

    fun switchCamera() = session.switchCamera()

    fun selectAudioOutput(output: AudioOutput) = session.selectAudioOutput(output)

    fun setLayout(layout: RoomLayout) = state.update { it.copy(layout = layout) }

    /** Pins [participantId] to the big tile of speaker view; null unpins (FR-VIEW-02). */
    fun pin(participantId: String?) =
        state.update { it.copy(pinnedId = participantId, layout = if (participantId != null) RoomLayout.Speaker else it.layout) }

    fun leave() {
        session.leave()
        state.update { it.copy(stage = MeetingStage.Ended(EndReason.Left), participants = emptyList()) }
    }

    /** Host only: ends the meeting for everyone (the API deletes the room). */
    fun endForEveryone() {
        val meetingId = state.value.meetingId ?: return
        if (state.value.ending) return
        state.update { it.copy(ending = true, error = null) }
        viewModelScope.launch {
            when (val result = meetings.endMeeting(meetingId)) {
                is AppResult.Success -> {
                    session.leave()
                    state.update {
                        it.copy(stage = MeetingStage.Ended(EndReason.EndedByHost), participants = emptyList(), ending = false)
                    }
                }
                is AppResult.Failure -> state.update { it.copy(ending = false, error = result.error) }
            }
        }
    }

    /** After a lost connection or leaving: back in, without the waiting room (FR-CONN-03). */
    fun rejoin() {
        state.update { it.copy(stage = MeetingStage.PreJoin, error = null) }
        join()
    }

    fun dismissError() = state.update { it.copy(error = null) }

    override fun onCleared() {
        waitJob?.cancel()
        session.stopPreview()
        if (state.value.stage == MeetingStage.InRoom) session.leave()
    }

    private fun create() {
        state.update { it.copy(stage = MeetingStage.Creating) }
        viewModelScope.launch {
            when (val result = meetings.createInstantMeeting()) {
                is AppResult.Success -> {
                    val meeting = result.value
                    state.update {
                        it.copy(
                            stage = MeetingStage.PreJoin,
                            code = meeting.code,
                            title = meeting.title,
                            meetingId = meeting.id,
                            created = true,
                        )
                    }
                    updatePreview()
                }
                is AppResult.Failure -> state.update { it.copy(stage = MeetingStage.CreateFailed(result.error)) }
            }
        }
    }

    private fun updatePreview() {
        val current = state.value
        val showsPreview = current.stage == MeetingStage.PreJoin || current.stage == MeetingStage.Waiting
        if (showsPreview && current.cameraOn && current.cameraAllowed == true) session.startPreview() else session.stopPreview()
    }

    private fun onJoinFailed(error: AppError) {
        state.update {
            when (error) {
                // The first request without a password only reveals the field.
                AppError.PasswordRequired ->
                    it.copy(joining = false, needsPassword = true, error = if (it.needsPassword) error else null)
                AppError.PasswordInvalid -> it.copy(joining = false, needsPassword = true, error = error)
                AppError.JoinDenied -> it.copy(joining = false, stage = MeetingStage.NotAdmitted(denied = true))
                else -> it.copy(joining = false, error = error)
            }
        }
    }

    private suspend fun enter(admission: Admission) {
        // Participants join muted when the meeting asks for it (FR-CTRL-05); they can unmute.
        val muted = admission.muteOnEntry && admission.role == MeetingRole.Participant
        val current = state.value
        state.update {
            it.copy(
                stage = MeetingStage.InRoom,
                joining = false,
                error = null,
                code = admission.code,
                title = admission.title,
                meetingId = admission.meetingId,
                role = admission.role,
                call = CallState.Connecting,
                connectedAtMillis = null,
                participants = emptyList(),
            )
        }
        session.connect(
            url = admission.liveKitUrl,
            token = admission.liveKitToken,
            microphoneOn = current.microphoneOn && !muted,
            cameraOn = current.cameraOn,
        )
        onCallState(session.state.value)
    }

    private fun waitForHost(waiting: JoinOutcome.Waiting) {
        waitingRequestId = waiting.requestId
        state.update {
            it.copy(stage = MeetingStage.Waiting, joining = false, title = waiting.title, meetingId = waiting.meetingId)
        }
        waitJob?.cancel()
        waitJob = viewModelScope.launch {
            var pause = waiting.pollAfterMs
            while (true) {
                delay(pause)
                when (val result = meetings.pollJoinRequest(waiting.requestId)) {
                    is AppResult.Success -> when (val status = result.value) {
                        is WaitingStatus.StillWaiting -> pause = status.pollAfterMs
                        is WaitingStatus.Admitted -> {
                            waitingRequestId = null
                            enter(status.admission)
                            return@launch
                        }
                        WaitingStatus.Denied -> {
                            waitingRequestId = null
                            state.update { it.copy(stage = MeetingStage.NotAdmitted(denied = true)) }
                            updatePreview()
                            return@launch
                        }
                        WaitingStatus.Expired -> {
                            waitingRequestId = null
                            state.update { it.copy(stage = MeetingStage.NotAdmitted(denied = false)) }
                            updatePreview()
                            return@launch
                        }
                    }
                    // A dropped connection: keep asking. Anything else ends the wait.
                    is AppResult.Failure -> if (result.error != AppError.Network) {
                        waitingRequestId = null
                        state.update { it.copy(stage = MeetingStage.PreJoin, error = result.error) }
                        updatePreview()
                        return@launch
                    }
                }
            }
        }
    }

    private fun onCallState(call: CallState) {
        state.update { current ->
            if (current.stage != MeetingStage.InRoom) return@update current
            when (call) {
                is CallState.Ended -> current.copy(call = call, stage = MeetingStage.Ended(call.reason), participants = emptyList())
                CallState.Connected -> current.copy(call = call, connectedAtMillis = current.connectedAtMillis ?: clock.millis())
                // A stale state of a previous call is not this one's.
                CallState.Idle -> current
                else -> current.copy(call = call)
            }
        }
    }

    companion object {
        /** Navigation argument: the meeting ID's digits, absent for New Meeting. */
        const val CODE_ARG = "code"
    }
}
