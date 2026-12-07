package io.github.ezraanugrah.meetly.core.domain

import io.github.ezraanugrah.meetly.core.model.MeetingRole
import kotlinx.coroutines.flow.StateFlow

/**
 * The live call: audio, video and who is in the room (docs/ARCHITECTURE.md §4.3, ADR 010).
 *
 * The only implementation shipped in the app is `LiveKitMeetingSession` in `:core:rtc`, the one
 * place that touches the LiveKit SDK. The interface is plain Kotlin so that view models and the
 * test double in `:core:testing` (`FakeMeetingSession`, for tests and previews only) need no
 * Android or LiveKit code. One call at a time.
 */
interface MeetingSession {
    val state: StateFlow<CallState>

    /** Everyone in the room, this device first, then in the order they joined. */
    val participants: StateFlow<List<ParticipantState>>

    /** The participant speaking most, or null when nobody speaks. */
    val activeSpeakerId: StateFlow<String?>

    val audioRoute: StateFlow<AudioRoute>

    /** The local camera before joining (pre-join screen); null while it is off. */
    val preview: StateFlow<VideoHandle?>

    /** Starts the camera preview. Needs the camera permission; does nothing without it. */
    fun startPreview()

    fun stopPreview()

    /**
     * Connects to the room with the API's [url] and [token], then turns the microphone and camera
     * on as chosen (each only with its permission). Returns when connected or failed: [state]
     * tells which.
     */
    suspend fun connect(url: String, token: String, microphoneOn: Boolean, cameraOn: Boolean)

    /** Returns the state actually reached (false when the permission is missing). */
    suspend fun setMicrophoneOn(on: Boolean): Boolean

    /** Off releases the camera hardware (FR-CTRL-02). */
    suspend fun setCameraOn(on: Boolean): Boolean

    /** Front ↔ back camera without leaving (FR-CTRL-03). */
    fun switchCamera()

    fun selectAudioOutput(output: AudioOutput)

    /** Leaves the room; the meeting goes on for the others (FR-END-01). */
    fun leave()
}

sealed interface CallState {
    data object Idle : CallState

    data object Connecting : CallState

    data object Connected : CallState

    /** The network dropped; the SDK is reconnecting by itself (FR-CONN-01, FR-CONN-02). */
    data object Reconnecting : CallState

    data class Ended(val reason: EndReason) : CallState
}

enum class EndReason {
    /** This device left. */
    Left,

    /** The host ended the meeting for everyone. */
    EndedByHost,

    /** A host removed this person. */
    Removed,

    /** The connection was lost and reconnecting gave up: Rejoin is offered (FR-CONN-03). */
    ConnectionLost,

    /** The room could not be entered at all. */
    Failed,
}

data class ParticipantState(
    /** LiveKit identity, `m_<memberId>`. */
    val id: String,
    val name: String,
    /** From the API's participant attributes; null when they are missing. */
    val role: MeetingRole?,
    val isGuest: Boolean,
    val isLocal: Boolean,
    val microphoneOn: Boolean,
    val cameraOn: Boolean,
    val speaking: Boolean,
    /** Camera video when it is on and received; null shows the avatar tile. */
    val video: VideoHandle?,
)

/**
 * A participant's video, opaque outside `:core:rtc`; shown with its `ParticipantVideo`
 * composable. A handle is stable while the same track is published.
 */
interface VideoHandle {
    /** Identifies the track, for Compose keys. */
    val key: String
}

enum class AudioOutput { Speaker, Earpiece, WiredHeadset, Bluetooth }

data class AudioRoute(val available: List<AudioOutput>, val selected: AudioOutput?) {
    companion object {
        val None = AudioRoute(emptyList(), null)
    }
}
