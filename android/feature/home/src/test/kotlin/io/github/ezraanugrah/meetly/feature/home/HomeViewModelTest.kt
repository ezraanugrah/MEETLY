package io.github.ezraanugrah.meetly.feature.home

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Clock
import java.time.ZoneId
import java.time.ZonedDateTime

class HomeViewModelTest {

    private val jakarta = ZoneId.of("Asia/Jakarta")

    private fun clockAt(time: String): Clock =
        Clock.fixed(ZonedDateTime.parse("2026-12-04T$time:00+07:00[Asia/Jakarta]").toInstant(), jakarta)

    @Test
    fun `greeting follows the Indonesian parts of the day`() {
        assertEquals(DayPeriod.Morning, HomeViewModel(clockAt("08:30")).uiState.value.period)
        assertEquals(DayPeriod.Midday, HomeViewModel(clockAt("12:00")).uiState.value.period)
        assertEquals(DayPeriod.Afternoon, HomeViewModel(clockAt("16:15")).uiState.value.period)
        assertEquals(DayPeriod.Evening, HomeViewModel(clockAt("19:00")).uiState.value.period)
        assertEquals(DayPeriod.Evening, HomeViewModel(clockAt("02:00")).uiState.value.period)
    }

    @Test
    fun `dashboard is marked as sample data`() {
        assertTrue(HomeViewModel(clockAt("08:30")).uiState.value.isSampleData)
    }

    @Test
    fun `sample meetings are upcoming, ordered and have valid IDs`() {
        val state = HomeViewModel(clockAt("08:30")).uiState.value
        val now = ZonedDateTime.now(clockAt("08:30"))
        assertTrue(state.upcoming.isNotEmpty())
        assertTrue(state.upcoming.all { it.start.isAfter(now) && it.end.isAfter(it.start) })
        assertEquals(state.upcoming.sortedBy { it.start }, state.upcoming)
        assertEquals("482 519 3760", state.upcoming.first().code.formatted)
    }
}
