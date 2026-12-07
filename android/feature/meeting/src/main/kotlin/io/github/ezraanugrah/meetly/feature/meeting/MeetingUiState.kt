package io.github.ezraanugrah.meetly.feature.meeting

import io.github.ezraanugrah.meetly.core.designsystem.component.MAX_TILES_PER_PAGE
import io.github.ezraanugrah.meetly.core.domain.AudioRoute
import io.github.ezraanugrah.meetly.core.domain.CallState
import io.github.ezraanugrah.meetly.core.domain.EndReason
import io.github.ezraanugrah.meetly.core.domain.ParticipantState
import io.github.ezraanugrah.meetly.core.domain.VideoHandle
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.MeetingCode
import io.github.ezraanugrah.meetly.core.model.MeetingRole

/** Where the person is in a meeting, from creating it to after it. */
sealed interface MeetingStage {
    /** New Meeting: the API is creating it. */
    data object Creating : MeetingStage

    data class CreateFailed(val error: AppError) : MeetingStage

    /** Camera preview, microphone and camera choice, password when asked (FR-MEET-05). */
    data object PreJoin : MeetingStage

    /** In the waiting room until a host admits or denies. */
    data object Waiting : MeetingStage

    data object InRoom : MeetingStage

    /** The host denied the request ([denied]) or nobody answered in time. */
    data class NotAdmitted(val denied: Boolean) : MeetingStage

    data class Ended(val reason: EndReason) : MeetingStage
}

enum class RoomLayout { Gallery, Speaker }

data class MeetingUiState(
    val stage: MeetingStage,
    /** Null only while a new meeting is being created. */
    val code: MeetingCode?,
    val title: String? = null,
    val meetingId: String? = null,
    /** True when this person created the meeting on this screen (New Meeting). */
    val created: Boolean = false,
    // Pre-join choices; kept in step with the room, so Rejoin uses the last state.
    val microphoneOn: Boolean = true,
    val cameraOn: Boolean = true,
    /** Null until the permission dialog has answered. */
    val microphoneAllowed: Boolean? = null,
    val cameraAllowed: Boolean? = null,
    val needsPassword: Boolean = false,
    val joining: Boolean = false,
    val error: AppError? = null,
    val preview: VideoHandle? = null,
    // The room.
    val role: MeetingRole? = null,
    val call: CallState = CallState.Idle,
    val participants: List<ParticipantState> = emptyList(),
    /** Last person who spoke; stays featured in speaker view while everyone is quiet. */
    val featuredSpeakerId: String? = null,
    val audioRoute: AudioRoute = AudioRoute.None,
    /** When this device entered the room, for the elapsed time in the top bar. */
    val connectedAtMillis: Long? = null,
    val layout: RoomLayout = RoomLayout.Gallery,
    val pinnedId: String? = null,
    val ending: Boolean = false,
) {
    val local: ParticipantState? get() = participants.firstOrNull { it.isLocal }

    val isHost: Boolean get() = role == MeetingRole.Host

    /** Gallery pages, this device always on the first (§7). */
    val pages: List<List<ParticipantState>> get() = galleryPages(participants)

    /** The big tile of speaker view. */
    val featured: ParticipantState? get() = featuredParticipant(participants, pinnedId, featuredSpeakerId)
}

/** Pages of at most [MAX_TILES_PER_PAGE] tiles; this device first, then in order of joining. */
internal fun galleryPages(participants: List<ParticipantState>): List<List<ParticipantState>> =
    participants.sortedByDescending { it.isLocal }.chunked(MAX_TILES_PER_PAGE)

/**
 * Speaker view shows the pinned person, else the last speaker, else the first other person,
 * else this device (alone in the room).
 */
internal fun featuredParticipant(
    participants: List<ParticipantState>,
    pinnedId: String?,
    speakerId: String?,
): ParticipantState? =
    participants.firstOrNull { it.id == pinnedId }
        ?: participants.firstOrNull { it.id == speakerId }
        ?: participants.firstOrNull { !it.isLocal }
        ?: participants.firstOrNull()
