package io.github.ezraanugrah.meetly

import io.github.ezraanugrah.meetly.core.model.SessionState
import io.github.ezraanugrah.meetly.core.testing.FakeAuthRepository
import io.github.ezraanugrah.meetly.core.testing.FakePreferencesRepository
import io.github.ezraanugrah.meetly.core.testing.MainDispatcherRule
import io.github.ezraanugrah.meetly.core.testing.sampleUser
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class AppViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    @Test
    fun `waits for the stored session, then follows it`() {
        val auth = FakeAuthRepository(SessionState.Loading)
        val viewModel = AppViewModel(auth, FakePreferencesRepository(seen = true))
        assertEquals(AppUiState.Loading, viewModel.uiState.value)

        auth.sessionState.value = SessionState.SignedIn(sampleUser)
        assertEquals(AppUiState.Ready(signedIn = true, onboardingSeen = true), viewModel.uiState.value)

        auth.sessionState.value = SessionState.SignedOut
        assertEquals(AppUiState.Ready(signedIn = false, onboardingSeen = true), viewModel.uiState.value)
    }

    @Test
    fun `onboarding is remembered and guests count as signed out`() {
        val auth = FakeAuthRepository(SessionState.Guest("Tamu"))
        val viewModel = AppViewModel(auth, FakePreferencesRepository(seen = false))
        assertEquals(AppUiState.Ready(signedIn = false, onboardingSeen = false), viewModel.uiState.value)

        viewModel.onboardingFinished()
        assertEquals(AppUiState.Ready(signedIn = false, onboardingSeen = true), viewModel.uiState.value)
    }
}
