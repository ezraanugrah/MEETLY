package io.github.ezraanugrah.meetly.feature.meeting

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.lifecycle.SavedStateHandle
import io.github.ezraanugrah.meetly.core.domain.AudioOutput
import io.github.ezraanugrah.meetly.core.domain.CallState
import io.github.ezraanugrah.meetly.core.domain.EndReason
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.model.JoinOutcome
import io.github.ezraanugrah.meetly.core.model.MeetingRole
import io.github.ezraanugrah.meetly.core.model.WaitingStatus
import io.github.ezraanugrah.meetly.core.testing.FakeMeetingRepository
import io.github.ezraanugrah.meetly.core.testing.FakeMeetingSession
import io.github.ezraanugrah.meetly.core.testing.MainDispatcherRule
import io.github.ezraanugrah.meetly.core.testing.localParticipant
import io.github.ezraanugrah.meetly.core.testing.remoteParticipant
import io.github.ezraanugrah.meetly.core.testing.sampleAdmission
import kotlinx.coroutines.ExperimentalCoroutinesApi
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

@OptIn(ExperimentalCoroutinesApi::class)
class MeetingViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val meetings = FakeMeetingRepository()
    private val session = FakeMeetingSession()
    private val clock = Clock.fixed(Instant.parse("2026-12-07T03:00:00Z"), ZoneOffset.UTC)

    private fun viewModel(code: String? = "1234567890") = MeetingViewModel(
        savedStateHandle = SavedStateHandle(if (code == null) emptyMap() else mapOf(MeetingViewModel.CODE_ARG to code)),
        meetings = meetings,
        session = session,
        clock = clock,
    )

    private fun MeetingViewModel.allowed() = onPermissions(cameraAllowed = true, microphoneAllowed = true)

    @Test
    fun `new meeting is created first, then pre-join`() {
        val vm = viewModel(code = null)
        val state = vm.uiState.value
        assertEquals(MeetingStage.PreJoin, state.stage)
        assertTrue(state.created)
        assertEquals("1234567890", state.code?.digits)
        assertEquals(listOf("create"), meetings.calls)
    }

    @Test
    fun `a failed creation can be tried again`() {
        meetings.nextError = AppError.Network
        val vm = viewModel(code = null)
        assertEquals(MeetingStage.CreateFailed(AppError.Network), vm.uiState.value.stage)
        vm.retryCreate()
        assertEquals(MeetingStage.PreJoin, vm.uiState.value.stage)
    }

    @Test
    fun `the preview runs while the camera is on and allowed`() {
        val vm = viewModel()
        vm.onPreJoinVisible(true)
        assertNull(vm.uiState.value.preview) // no answer from the permission dialog yet
        vm.allowed()
        assertNotNull(vm.uiState.value.preview)
        vm.setCameraChoice(false)
        assertNull(vm.uiState.value.preview)
    }

    @Test
    fun `joins with the chosen microphone and camera`() {
        val vm = viewModel()
        vm.allowed()
        vm.setCameraChoice(false)
        vm.join()

        assertTrue("connect:wss://livekit.example.test:mic=true:cam=false" in session.calls)
        val state = vm.uiState.value
        assertEquals(MeetingStage.InRoom, state.stage)
        assertEquals(CallState.Connected, state.call)
        assertEquals(MeetingRole.Host, state.role)
        assertEquals(clock.millis(), state.connectedAtMillis)
        assertEquals(1, state.participants.size)
    }

    @Test
    fun `without permissions it joins with microphone and camera off`() {
        val vm = viewModel()
        vm.onPermissions(cameraAllowed = false, microphoneAllowed = false)
        vm.setMicrophoneChoice(true)
        vm.join()
        assertTrue("connect:wss://livekit.example.test:mic=false:cam=false" in session.calls)
    }

    @Test
    fun `participants join muted when the meeting asks, hosts do not`() {
        meetings.joinAnswers = mutableListOf(
            AppResult.Success(JoinOutcome.Admitted(sampleAdmission(role = MeetingRole.Participant, muteOnEntry = true))),
        )
        val vm = viewModel()
        vm.allowed()
        vm.join()
        assertTrue("connect:wss://livekit.example.test:mic=false:cam=true" in session.calls)

        session.calls.clear()
        meetings.joinAnswers = mutableListOf(
            AppResult.Success(JoinOutcome.Admitted(sampleAdmission(role = MeetingRole.Host, muteOnEntry = true))),
        )
        val host = viewModel()
        host.allowed()
        host.join()
        assertTrue("connect:wss://livekit.example.test:mic=true:cam=true" in session.calls)
    }

    @Test
    fun `asks for the password, then explains a wrong one`() {
        val vm = viewModel()
        meetings.nextError = AppError.PasswordRequired
        vm.join()
        assertTrue(vm.uiState.value.needsPassword)
        assertNull(vm.uiState.value.error) // the field appears, no error yet

        meetings.nextError = AppError.PasswordInvalid
        vm.password.setTextAndPlaceCursorAtEnd(" rahasia ")
        vm.join()
        assertEquals(AppError.PasswordInvalid, vm.uiState.value.error)
        assertEquals("join:1234567890:rahasia", meetings.calls.last())

        vm.join()
        assertEquals(MeetingStage.InRoom, vm.uiState.value.stage)
    }

    @Test
    fun `shows why joining failed`() {
        val vm = viewModel()
        meetings.nextError = AppError.MeetingNotFound
        vm.join()
        assertEquals(MeetingStage.PreJoin, vm.uiState.value.stage)
        assertEquals(AppError.MeetingNotFound, vm.uiState.value.error)
        assertFalse(vm.uiState.value.joining)

        meetings.nextError = AppError.JoinDenied
        vm.join()
        assertEquals(MeetingStage.NotAdmitted(denied = true), vm.uiState.value.stage)
    }

    @Test
    fun `waits in the waiting room until a host admits`() {
        meetings.joinAnswers = mutableListOf(AppResult.Success(waiting()))
        meetings.pollAnswers = mutableListOf(
            AppResult.Success(WaitingStatus.StillWaiting(pollAfterMs = 2_000)),
            AppResult.Failure(AppError.Network), // a dropped connection keeps the wait going
            AppResult.Success(WaitingStatus.Admitted(sampleAdmission(role = MeetingRole.Participant))),
        )
        val vm = viewModel()
        vm.allowed()
        vm.join()
        assertEquals(MeetingStage.Waiting, vm.uiState.value.stage)

        advance(2_000)
        advance(2_000)
        assertEquals(MeetingStage.Waiting, vm.uiState.value.stage)
        advance(2_000)
        assertEquals(MeetingStage.InRoom, vm.uiState.value.stage)
        assertEquals(3, meetings.calls.count { it.startsWith("poll:") })
    }

    @Test
    fun `a denied or expired request can be asked again`() {
        meetings.joinAnswers = mutableListOf(AppResult.Success(waiting()))
        meetings.pollAnswers = mutableListOf(AppResult.Success(WaitingStatus.Denied))
        val vm = viewModel()
        vm.join()
        advance(2_000)
        assertEquals(MeetingStage.NotAdmitted(denied = true), vm.uiState.value.stage)
        vm.askAgain()
        assertEquals(MeetingStage.PreJoin, vm.uiState.value.stage)

        meetings.pollAnswers = mutableListOf(AppResult.Success(WaitingStatus.Expired))
        vm.join()
        advance(2_000)
        assertEquals(MeetingStage.NotAdmitted(denied = false), vm.uiState.value.stage)
    }

    @Test
    fun `cancelling the wait tells the API and stops polling`() {
        meetings.joinAnswers = mutableListOf(AppResult.Success(waiting()))
        val vm = viewModel()
        vm.join()
        vm.cancelWaiting()
        assertEquals(MeetingStage.PreJoin, vm.uiState.value.stage)
        assertTrue("cancel:jr_1" in meetings.calls)
        advance(10_000)
        assertEquals(0, meetings.calls.count { it.startsWith("poll:") })
    }

    @Test
    fun `the room follows the call`() {
        val vm = viewModel()
        vm.allowed()
        vm.join()
        session.participants.value = listOf(
            localParticipant(microphoneOn = false, cameraOn = true),
            remoteParticipant(1, speaking = true),
        )
        session.activeSpeakerId.value = "m_remote1"
        val state = vm.uiState.value
        assertEquals(2, state.participants.size)
        assertFalse(state.microphoneOn)
        assertEquals("m_remote1", state.featured?.id)

        vm.toggleMicrophone()
        assertEquals("mic:true", session.calls.last())
        vm.selectAudioOutput(AudioOutput.Earpiece)
        assertEquals(AudioOutput.Earpiece, vm.uiState.value.audioRoute.selected)
        vm.pin("m_local")
        assertEquals(RoomLayout.Speaker, vm.uiState.value.layout)
        assertEquals("m_local", vm.uiState.value.featured?.id)
    }

    @Test
    fun `reconnecting shows, and a lost connection offers rejoin`() {
        val vm = viewModel()
        vm.join()
        session.state.value = CallState.Reconnecting
        assertEquals(CallState.Reconnecting, vm.uiState.value.call)
        session.state.value = CallState.Ended(EndReason.ConnectionLost)
        assertEquals(MeetingStage.Ended(EndReason.ConnectionLost), vm.uiState.value.stage)

        vm.rejoin()
        assertEquals(MeetingStage.InRoom, vm.uiState.value.stage)
        assertEquals(2, meetings.calls.count { it.startsWith("join:") })
    }

    @Test
    fun `a room that cannot be entered ends as failed`() {
        session.connectResult = CallState.Ended(EndReason.Failed)
        val vm = viewModel()
        vm.join()
        assertEquals(MeetingStage.Ended(EndReason.Failed), vm.uiState.value.stage)
    }

    @Test
    fun `leaving and ending for everyone`() {
        val vm = viewModel()
        vm.join()
        vm.leave()
        assertEquals(MeetingStage.Ended(EndReason.Left), vm.uiState.value.stage)
        assertEquals("leave", session.calls.last())

        val host = viewModel()
        host.join()
        host.endForEveryone()
        assertEquals("end:meeting-1", meetings.calls.last())
        assertEquals(MeetingStage.Ended(EndReason.EndedByHost), host.uiState.value.stage)
    }

    @Test
    fun `a failed end keeps the host in the room with the error`() {
        val vm = viewModel()
        vm.join()
        meetings.nextError = AppError.Network
        vm.endForEveryone()
        assertEquals(MeetingStage.InRoom, vm.uiState.value.stage)
        assertEquals(AppError.Network, vm.uiState.value.error)
        assertFalse(vm.uiState.value.ending)
    }

    private fun waiting() = JoinOutcome.Waiting(
        meetingId = "meeting-1",
        title = "Rina's meeting",
        requestId = "jr_1",
        pollAfterMs = 2_000,
    )

    private fun advance(millis: Long) {
        main.dispatcher.scheduler.advanceTimeBy(millis)
        main.dispatcher.scheduler.runCurrent()
    }
}
