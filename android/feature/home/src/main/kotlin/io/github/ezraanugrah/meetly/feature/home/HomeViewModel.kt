package io.github.ezraanugrah.meetly.feature.home

import androidx.lifecycle.ViewModel
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.ezraanugrah.meetly.core.model.MeetingCode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.time.Clock
import java.time.ZonedDateTime
import java.time.temporal.ChronoUnit
import javax.inject.Inject

/**
 * Dashboard state.
 *
 * 🎭 Mock UI: the name and meetings are sample data until accounts (Phase 2) and the
 * meetings API (Phase 3) exist. Only the greeting is real (it follows the phone's clock).
 */
@HiltViewModel
class HomeViewModel @Inject constructor(clock: Clock) : ViewModel() {
    private val state = MutableStateFlow(sampleHomeState(clock))
    val uiState: StateFlow<HomeUiState> = state.asStateFlow()
}

/** Sample state at a fixed time (08:30 in Jakarta), for previews and screenshots. */
fun sampleHomeStateForPreview(): HomeUiState = sampleHomeState(
    Clock.fixed(java.time.Instant.parse("2026-12-04T01:30:00Z"), java.time.ZoneId.of("Asia/Jakarta")),
)

internal fun sampleHomeState(clock: Clock): HomeUiState {
    val now = ZonedDateTime.now(clock)
    val nextHour = now.truncatedTo(ChronoUnit.HOURS).plusHours(1)
    val tomorrowAfternoon = now.toLocalDate().plusDays(1).atTime(14, 0).atZone(now.zone)
    return HomeUiState(
        firstName = "Rina",
        period = DayPeriod.at(now.hour),
        today = now.toLocalDate(),
        upcoming = listOf(
            UpcomingMeeting(
                id = "sample-1",
                title = "Weekly Team Sync",
                start = nextHour,
                end = nextHour.plusHours(1),
                code = requireNotNull(MeetingCode.parse("4825193760")),
            ),
            UpcomingMeeting(
                id = "sample-2",
                title = "Project Review",
                start = tomorrowAfternoon,
                end = tomorrowAfternoon.plusMinutes(45),
                code = requireNotNull(MeetingCode.parse("7310462985")),
            ),
        ),
        isSampleData = true,
    )
}
