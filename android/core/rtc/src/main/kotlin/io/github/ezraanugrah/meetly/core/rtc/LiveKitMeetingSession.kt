package io.github.ezraanugrah.meetly.core.rtc

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat
import com.twilio.audioswitch.AudioDevice
import dagger.hilt.android.qualifiers.ApplicationContext
import io.github.ezraanugrah.meetly.core.domain.AudioOutput
import io.github.ezraanugrah.meetly.core.domain.AudioRoute
import io.github.ezraanugrah.meetly.core.domain.CallState
import io.github.ezraanugrah.meetly.core.domain.EndReason
import io.github.ezraanugrah.meetly.core.domain.MeetingSession
import io.github.ezraanugrah.meetly.core.domain.ParticipantState
import io.github.ezraanugrah.meetly.core.domain.VideoHandle
import io.livekit.android.LiveKit
import io.livekit.android.RoomOptions
import io.livekit.android.events.RoomEvent
import io.livekit.android.events.collect
import io.livekit.android.room.Room
import io.livekit.android.room.participant.AudioPresets
import io.livekit.android.room.participant.AudioTrackPublishDefaults
import io.livekit.android.room.participant.Participant
import io.livekit.android.room.participant.VideoTrackPublishDefaults
import io.livekit.android.room.track.CameraPosition
import io.livekit.android.room.track.LocalAudioTrackOptions
import io.livekit.android.room.track.LocalVideoTrack
import io.livekit.android.room.track.LocalVideoTrackOptions
import io.livekit.android.room.track.Track
import io.livekit.android.room.track.VideoPreset169
import io.livekit.android.room.track.VideoTrack
import io.livekit.android.util.flow
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject
import javax.inject.Singleton

/**
 * [MeetingSession] on the LiveKit Android SDK: the only class that drives a LiveKit room
 * (ADR 010). Room options are set explicitly, because the SDK leaves adaptive stream and
 * dynacast off by default (ADR 015). A fresh [Room] is made for each call and released after.
 */
@Singleton
class LiveKitMeetingSession @Inject constructor(
    @param:ApplicationContext private val context: Context,
) : MeetingSession {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var room: Room? = null
    private var roomJob: Job? = null
    private var previewTrack: LocalVideoTrack? = null
    private var leaving = false

    private val mutableState = MutableStateFlow<CallState>(CallState.Idle)
    override val state: StateFlow<CallState> = mutableState.asStateFlow()

    private val mutableParticipants = MutableStateFlow<List<ParticipantState>>(emptyList())
    override val participants: StateFlow<List<ParticipantState>> = mutableParticipants.asStateFlow()

    private val mutableActiveSpeaker = MutableStateFlow<String?>(null)
    override val activeSpeakerId: StateFlow<String?> = mutableActiveSpeaker.asStateFlow()

    private val mutableAudioRoute = MutableStateFlow(AudioRoute.None)
    override val audioRoute: StateFlow<AudioRoute> = mutableAudioRoute.asStateFlow()

    private val mutablePreview = MutableStateFlow<VideoHandle?>(null)
    override val preview: StateFlow<VideoHandle?> = mutablePreview.asStateFlow()

    override fun startPreview() {
        if (previewTrack != null || !granted(Manifest.permission.CAMERA)) return
        val room = currentRoom()
        val track = runCatching { room.localParticipant.createVideoTrack() }.getOrNull() ?: return
        track.startCapture()
        previewTrack = track
        mutablePreview.value = LiveKitVideo(track, room, mirror = true)
    }

    override fun stopPreview() {
        previewTrack?.let {
            it.stopCapture()
            it.dispose()
        }
        previewTrack = null
        mutablePreview.value = null
        // A room made only for the preview is released with it.
        if (mutableState.value !is CallState.Connecting && mutableState.value !is CallState.Connected &&
            mutableState.value !is CallState.Reconnecting
        ) {
            releaseRoom()
        }
    }

    override suspend fun connect(url: String, token: String, microphoneOn: Boolean, cameraOn: Boolean) {
        stopPreview()
        leaving = false
        mutableState.value = CallState.Connecting
        val room = currentRoom()
        observe(room)
        try {
            room.connect(url, token)
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            finish(EndReason.Failed)
            return
        }
        if (mutableState.value is CallState.Ended) return
        mutableState.value = CallState.Connected
        if (microphoneOn) setMicrophoneOn(true)
        if (cameraOn) setCameraOn(true)
        CallService.start(context)
        refresh()
    }

    override suspend fun setMicrophoneOn(on: Boolean): Boolean {
        val room = room ?: return false
        if (on && !granted(Manifest.permission.RECORD_AUDIO)) return false
        runCatching { room.localParticipant.setMicrophoneEnabled(on) }
        refresh()
        return room.localParticipant.isOn(Track.Source.MICROPHONE)
    }

    override suspend fun setCameraOn(on: Boolean): Boolean {
        val room = room ?: return false
        if (on && !granted(Manifest.permission.CAMERA)) return false
        runCatching { room.localParticipant.setCameraEnabled(on) }
        refresh()
        return room.localParticipant.isOn(Track.Source.CAMERA)
    }

    override fun switchCamera() {
        val track = (room?.localParticipant?.getTrackPublication(Track.Source.CAMERA)?.track as? LocalVideoTrack)
            ?: previewTrack
            ?: return
        val next = if (track.options.position == CameraPosition.BACK) CameraPosition.FRONT else CameraPosition.BACK
        runCatching { track.switchCamera(position = next) }
        if (track === previewTrack) {
            room?.let { mutablePreview.value = LiveKitVideo(track, it, mirror = next == CameraPosition.FRONT) }
        }
        refresh()
    }

    override fun selectAudioOutput(output: AudioOutput) {
        val handler = room?.audioSwitchHandler ?: return
        val device = handler.availableAudioDevices.firstOrNull { it.output() == output } ?: return
        handler.selectDevice(device)
        updateAudioRoute()
    }

    override fun leave() {
        leaving = true
        val room = room
        if (room == null) {
            finish(EndReason.Left)
        } else {
            // Disconnected arrives as an event and finishes the call; finish here too in case
            // the room never connected.
            room.disconnect()
            finish(EndReason.Left)
        }
    }

    private fun currentRoom(): Room = room ?: LiveKit.create(context, ROOM_OPTIONS).also { created ->
        room = created
        created.audioSwitchHandler?.let { handler ->
            // A video call: the loudspeaker before the earpiece, headsets before both (FR-CTRL-04).
            handler.preferredDeviceList = listOf(
                AudioDevice.BluetoothHeadset::class.java,
                AudioDevice.WiredHeadset::class.java,
                AudioDevice.Speakerphone::class.java,
                AudioDevice.Earpiece::class.java,
            )
            handler.audioDeviceChangeListener = { _, _ -> updateAudioRoute() }
        }
    }

    private fun observe(room: Room) {
        roomJob?.cancel()
        roomJob = scope.launch {
            launch {
                room::state.flow.collect { roomState ->
                    when (roomState) {
                        Room.State.RECONNECTING -> if (mutableState.value is CallState.Connected) {
                            mutableState.value = CallState.Reconnecting
                        }
                        Room.State.CONNECTED -> if (mutableState.value is CallState.Reconnecting) {
                            mutableState.value = CallState.Connected
                        }
                        else -> Unit
                    }
                }
            }
            launch {
                room.events.collect { event ->
                    if (event is RoomEvent.Disconnected) {
                        finish(endReasonOf(event.reason.name, leaving))
                    } else {
                        refresh()
                    }
                }
            }
        }
    }

    /** Rebuilds the participant list from the room; cheap for at most 10 people. */
    private fun refresh() {
        val room = room ?: return
        val local = room.localParticipant
        val everyone: List<Participant> = listOf(local) + room.remoteParticipants.values
        mutableParticipants.value = everyone.mapNotNull { it.toState(room, isLocal = it === local) }
        mutableActiveSpeaker.value = activeSpeakerOf(
            room.activeSpeakers.mapNotNull { speaker -> speaker.identity?.value?.let { it to (speaker === local) } },
        )
        updateAudioRoute()
    }

    private fun Participant.toState(room: Room, isLocal: Boolean): ParticipantState? {
        val identity = identity?.value ?: return null
        val camera = getTrackPublication(Track.Source.CAMERA)
        val videoTrack = (camera?.track as? VideoTrack)?.takeIf { camera.muted.not() }
        val front = (videoTrack as? LocalVideoTrack)?.options?.position != CameraPosition.BACK
        return ParticipantState(
            id = identity,
            name = displayNameOf(name, identity),
            role = roleOf(attributes),
            isGuest = isGuest(attributes),
            isLocal = isLocal,
            microphoneOn = isOn(Track.Source.MICROPHONE),
            cameraOn = videoTrack != null,
            speaking = isSpeaking,
            video = videoTrack?.let { LiveKitVideo(it, room, mirror = isLocal && front) },
        )
    }

    private fun Participant.isOn(source: Track.Source): Boolean {
        val publication = getTrackPublication(source) ?: return false
        return !publication.muted && publication.track != null
    }

    private fun updateAudioRoute() {
        val handler = room?.audioSwitchHandler ?: return
        mutableAudioRoute.value = AudioRoute(
            available = handler.availableAudioDevices.mapNotNull { it.output() }.distinct(),
            selected = handler.selectedAudioDevice?.output(),
        )
    }

    private fun AudioDevice.output(): AudioOutput? = audioOutputOf(javaClass.simpleName)

    private fun finish(reason: EndReason) {
        if (mutableState.value is CallState.Ended) return
        mutableState.value = CallState.Ended(reason)
        CallService.stop(context)
        // Not inside the room's own event collector, which this cancels.
        scope.launch { releaseRoom() }
    }

    private fun releaseRoom() {
        roomJob?.cancel()
        roomJob = null
        previewTrack?.dispose()
        previewTrack = null
        mutablePreview.value = null
        room?.let {
            it.audioSwitchHandler?.audioDeviceChangeListener = null
            it.disconnect()
            it.release()
        }
        room = null
        mutableParticipants.value = emptyList()
        mutableActiveSpeaker.value = null
        mutableAudioRoute.value = AudioRoute.None
    }

    private fun granted(permission: String): Boolean =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    private companion object {
        /** ADR 015: data use is what decides these, not the SDK's defaults. */
        val ROOM_OPTIONS = RoomOptions(
            adaptiveStream = true,
            dynacast = true,
            audioTrackCaptureDefaults = LocalAudioTrackOptions(
                noiseSuppression = true,
                echoCancellation = true,
                autoGainControl = true,
                highPassFilter = true,
                typingNoiseDetection = true,
            ),
            videoTrackCaptureDefaults = LocalVideoTrackOptions(
                position = CameraPosition.FRONT,
                captureParams = VideoPreset169.H720.capture,
            ),
            audioTrackPublishDefaults = AudioTrackPublishDefaults(
                audioBitrate = AudioPresets.SPEECH.maxBitrate,
                dtx = true,
            ),
            videoTrackPublishDefaults = VideoTrackPublishDefaults(simulcast = true),
        )
    }
}

/** A LiveKit video track and the room whose renderer context draws it. */
internal class LiveKitVideo(val track: VideoTrack, val room: Room, val mirror: Boolean) : VideoHandle {
    override val key: String get() = track.sid ?: "local-${System.identityHashCode(track)}"

    override fun equals(other: Any?): Boolean =
        other is LiveKitVideo && other.track === track && other.mirror == mirror

    override fun hashCode(): Int = System.identityHashCode(track) * 31 + mirror.hashCode()
}
