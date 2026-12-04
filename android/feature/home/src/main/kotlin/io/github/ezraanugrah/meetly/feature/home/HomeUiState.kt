package io.github.ezraanugrah.meetly.feature.home

import io.github.ezraanugrah.meetly.core.model.MeetingCode
import java.time.LocalDate
import java.time.ZonedDateTime

/** Part of the day, for the greeting. Indonesian has four (pagi, siang, sore, malam). */
enum class DayPeriod {
    Morning,
    Midday,
    Afternoon,
    Evening,
    ;

    companion object {
        fun at(hour: Int): DayPeriod = when (hour) {
            in 4..10 -> Morning
            in 11..14 -> Midday
            in 15..17 -> Afternoon
            else -> Evening
        }
    }
}

data class UpcomingMeeting(
    val id: String,
    val title: String,
    val start: ZonedDateTime,
    val end: ZonedDateTime,
    val code: MeetingCode,
)

data class HomeUiState(
    /** The account's display name; empty for a moment while the session loads. */
    val displayName: String,
    val period: DayPeriod,
    val today: LocalDate,
    /** Empty until the meetings API exists (Phase 3). */
    val upcoming: List<UpcomingMeeting>,
) {
    /** First word of the name, for the greeting ("Good morning, Rina"). */
    val firstName: String get() = displayName.substringBefore(' ')
}
