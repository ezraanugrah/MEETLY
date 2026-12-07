package io.github.ezraanugrah.meetly.core.domain

import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.model.JoinOutcome
import io.github.ezraanugrah.meetly.core.model.Meeting
import io.github.ezraanugrah.meetly.core.model.MeetingCode
import io.github.ezraanugrah.meetly.core.model.WaitingStatus

/** Meetings and joining them (docs/API_SPECIFICATION.md §5–§7). */
interface MeetingRepository {
    /** An instant meeting with the default options (waiting room on); the caller is its host. */
    suspend fun createInstantMeeting(): AppResult<Meeting>

    /** Asks to join. Joining again later reuses the membership (rejoin, FR-CONN-03). */
    suspend fun join(code: MeetingCode, password: String? = null): AppResult<JoinOutcome>

    suspend fun pollJoinRequest(requestId: String): AppResult<WaitingStatus>

    suspend fun cancelJoinRequest(requestId: String): AppResult<Unit>

    /** Host only: disconnects everyone and ends the meeting. */
    suspend fun endMeeting(meetingId: String): AppResult<Unit>
}
