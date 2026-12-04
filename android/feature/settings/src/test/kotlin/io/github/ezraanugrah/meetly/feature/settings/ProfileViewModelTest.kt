package io.github.ezraanugrah.meetly.feature.settings

import io.github.ezraanugrah.meetly.core.domain.FieldProblem
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.SessionState
import io.github.ezraanugrah.meetly.core.testing.FakeAccountRepository
import io.github.ezraanugrah.meetly.core.testing.FakeAuthRepository
import io.github.ezraanugrah.meetly.core.testing.MainDispatcherRule
import io.github.ezraanugrah.meetly.core.testing.sampleUser
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class ProfileViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val auth = FakeAuthRepository(SessionState.SignedIn(sampleUser))
    private val account = FakeAccountRepository(auth)
    // Created lazily: field initialisers run before the rule installs the test Main dispatcher.
    private val viewModel by lazy { ProfileViewModel(auth, account) }

    private fun TestScope.collect() {
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { viewModel.uiState.collect() }
    }

    @Test
    fun `shows the signed-in user and refreshes the profile`() = runTest {
        collect()
        assertEquals("Rina Kartika", viewModel.uiState.value.user?.displayName)
        assertEquals(listOf("refreshProfile"), account.calls)
    }

    @Test
    fun `an empty name is refused before calling the server`() = runTest {
        collect()
        viewModel.open(ProfileDialog.EditName)
        viewModel.saveName("   ")
        assertEquals(FieldProblem.Required, viewModel.uiState.value.nameProblem)
        assertEquals(ProfileDialog.EditName, viewModel.uiState.value.dialog)
    }

    @Test
    fun `saving the name closes the dialog and confirms`() = runTest {
        collect()
        viewModel.open(ProfileDialog.EditName)
        viewModel.saveName("Rina K.")
        val state = viewModel.uiState.value
        assertNull(state.dialog)
        assertEquals(ProfileNotice.NameUpdated, state.notice)
        assertEquals("Rina K.", state.user?.displayName)
    }

    @Test
    fun `sign out of all devices keeps the dialog open with the error when offline`() = runTest {
        collect()
        auth.nextError = AppError.Network
        viewModel.open(ProfileDialog.SignOutAll)
        viewModel.signOutAllDevices()
        assertEquals(ProfileDialog.SignOutAll, viewModel.uiState.value.dialog)
        assertEquals(AppError.Network, viewModel.uiState.value.error)
        assertTrue(auth.sessionState.value is SessionState.SignedIn)
    }

    @Test
    fun `a wrong password keeps the account and deleting with the right one ends the session`() = runTest {
        collect()
        viewModel.open(ProfileDialog.DeleteAccount)
        account.nextError = AppError.InvalidCredentials
        viewModel.deleteAccount("wrong")
        assertEquals(AppError.InvalidCredentials, viewModel.uiState.value.error)
        assertTrue(auth.sessionState.value is SessionState.SignedIn)

        viewModel.deleteAccount("right password")
        assertEquals(SessionState.SignedOut, auth.sessionState.value)
    }

    @Test
    fun `sign out ends the session`() = runTest {
        collect()
        viewModel.signOut()
        assertEquals(SessionState.SignedOut, auth.sessionState.value)
    }
}
