package io.github.ezraanugrah.meetly.core.model

/** A member's role in one meeting (docs/API_SPECIFICATION.md §2). Guests are always participants. */
enum class MeetingRole {
    Host,
    Cohost,
    Participant,
    ;

    /** Hosts and co-hosts run the meeting: waiting room, ending it for everyone. */
    val isStaff: Boolean get() = this != Participant
}

/** A meeting just created by its host (`POST /meetings`). */
data class Meeting(
    val id: String,
    val code: MeetingCode,
    val title: String,
)

/** Everything needed to enter a meeting's LiveKit room, from an admitted join (API §6). */
data class Admission(
    val meetingId: String,
    val code: MeetingCode,
    val title: String,
    /** The meeting asks people to join with the microphone off (FR-CTRL-05). */
    val muteOnEntry: Boolean,
    val role: MeetingRole,
    val liveKitUrl: String,
    /** Short-lived (10 minutes): only used to connect, never stored. */
    val liveKitToken: String,
)

/** Answer to `POST /meetings/join`: in, or asked to wait for the host. */
sealed interface JoinOutcome {
    data class Admitted(val admission: Admission) : JoinOutcome

    data class Waiting(
        val meetingId: String,
        val title: String,
        val requestId: String,
        val pollAfterMs: Long,
    ) : JoinOutcome
}

/** A waiting-room request, as its owner sees it while polling. */
sealed interface WaitingStatus {
    data class StillWaiting(val pollAfterMs: Long) : WaitingStatus

    data class Admitted(val admission: Admission) : WaitingStatus

    data object Denied : WaitingStatus

    /** Cancelled, or not answered in time. */
    data object Expired : WaitingStatus
}
