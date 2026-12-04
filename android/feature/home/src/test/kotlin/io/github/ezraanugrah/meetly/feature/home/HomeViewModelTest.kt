package io.github.ezraanugrah.meetly.feature.home

import io.github.ezraanugrah.meetly.core.model.SessionState
import io.github.ezraanugrah.meetly.core.testing.FakeAccountRepository
import io.github.ezraanugrah.meetly.core.testing.FakeAuthRepository
import io.github.ezraanugrah.meetly.core.testing.MainDispatcherRule
import io.github.ezraanugrah.meetly.core.testing.sampleUser
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.Clock
import java.time.ZoneId
import java.time.ZonedDateTime

class HomeViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val jakarta = ZoneId.of("Asia/Jakarta")

    private fun clockAt(time: String): Clock =
        Clock.fixed(ZonedDateTime.parse("2026-12-04T$time:00+07:00[Asia/Jakarta]").toInstant(), jakarta)

    @Test
    fun `greeting follows the Indonesian parts of the day`() {
        assertEquals(DayPeriod.Morning, homeState("Rina", clockAt("08:30")).period)
        assertEquals(DayPeriod.Midday, homeState("Rina", clockAt("12:00")).period)
        assertEquals(DayPeriod.Afternoon, homeState("Rina", clockAt("16:15")).period)
        assertEquals(DayPeriod.Evening, homeState("Rina", clockAt("19:00")).period)
        assertEquals(DayPeriod.Evening, homeState("Rina", clockAt("02:00")).period)
    }

    @Test
    fun `shows the signed-in user's first name and no sample meetings`() = runTest {
        val auth = FakeAuthRepository(SessionState.SignedIn(sampleUser))
        val account = FakeAccountRepository(auth)
        val viewModel = HomeViewModel(auth, account, clockAt("08:30"))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { viewModel.uiState.collect() }

        val state = viewModel.uiState.value
        assertEquals("Rina Kartika", state.displayName)
        assertEquals("Rina", state.firstName)
        assertTrue(state.upcoming.isEmpty())
        assertEquals(listOf("refreshProfile"), account.calls)

        auth.sessionState.value = SessionState.SignedIn(sampleUser.copy(displayName = "Ana Putri"))
        assertEquals("Ana", viewModel.uiState.value.firstName)
    }
}
