package io.github.ezraanugrah.meetly.core.rtc

import io.github.ezraanugrah.meetly.core.domain.AudioOutput
import io.github.ezraanugrah.meetly.core.domain.EndReason
import io.github.ezraanugrah.meetly.core.model.MeetingRole

// Pure translations from what LiveKit reports to Meetly's call state, kept apart from the SDK
// objects so they are unit-tested without a room.

/** The role the API wrote into the participant's attributes (API §8: `role`, `memberId`, `guest`). */
internal fun roleOf(attributes: Map<String, String>): MeetingRole? = when (attributes["role"]) {
    "host" -> MeetingRole.Host
    "cohost" -> MeetingRole.Cohost
    "participant" -> MeetingRole.Participant
    else -> null
}

internal fun isGuest(attributes: Map<String, String>): Boolean = attributes["guest"] == "true"

/** Names come from the API; an empty one (should not happen) falls back to the identity. */
internal fun displayNameOf(name: String?, identity: String): String =
    name?.trim()?.takeIf { it.isNotEmpty() } ?: identity

/**
 * Why the room closed, from LiveKit's disconnect reason (its enum name, so this stays free of
 * SDK types). [leaving] is true when this device asked to leave.
 */
internal fun endReasonOf(reason: String?, leaving: Boolean): EndReason = when {
    leaving -> EndReason.Left
    reason == "ROOM_DELETED" || reason == "ROOM_CLOSED" -> EndReason.EndedByHost
    reason == "PARTICIPANT_REMOVED" -> EndReason.Removed
    reason == "CLIENT_INITIATED" -> EndReason.Left
    reason == "JOIN_FAILURE" -> EndReason.Failed
    // Server shutdown, signal closed, timeouts, duplicate identity, unknown.
    else -> EndReason.ConnectionLost
}

/** Kinds of audio device, from the class names of the `audioswitch` library. */
internal fun audioOutputOf(deviceClassName: String): AudioOutput? = when (deviceClassName) {
    "Speakerphone" -> AudioOutput.Speaker
    "Earpiece" -> AudioOutput.Earpiece
    "WiredHeadset" -> AudioOutput.WiredHeadset
    "BluetoothHeadset" -> AudioOutput.Bluetooth
    else -> null
}

/**
 * The speaker to feature: the loudest remote speaker, else this device if it speaks; LiveKit
 * lists active speakers loudest first. Null when nobody speaks.
 */
internal fun activeSpeakerOf(speakers: List<Pair<String, Boolean>>): String? =
    speakers.firstOrNull { (_, isLocal) -> !isLocal }?.first ?: speakers.firstOrNull()?.first
