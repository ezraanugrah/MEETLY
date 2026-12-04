package io.github.ezraanugrah.meetly.feature.settings

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import io.github.ezraanugrah.meetly.core.domain.FieldProblem
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.SessionState
import io.github.ezraanugrah.meetly.core.testing.FakeAccountRepository
import io.github.ezraanugrah.meetly.core.testing.FakeAuthRepository
import io.github.ezraanugrah.meetly.core.testing.MainDispatcherRule
import io.github.ezraanugrah.meetly.core.testing.sampleUser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class ChangePasswordViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val account = FakeAccountRepository(FakeAuthRepository(SessionState.SignedIn(sampleUser)))
    private val viewModel = ChangePasswordViewModel(account)

    private fun fill(current: String, new: String, confirm: String = new) {
        viewModel.current.setTextAndPlaceCursorAtEnd(current)
        viewModel.new.setTextAndPlaceCursorAtEnd(new)
        viewModel.confirm.setTextAndPlaceCursorAtEnd(confirm)
    }

    @Test
    fun `checks the fields first`() {
        fill(current = "", new = "short", confirm = "different")
        viewModel.submit()
        val state = viewModel.uiState.value
        assertEquals(FieldProblem.Required, state.currentProblem)
        assertEquals(FieldProblem.PasswordTooShort, state.newProblem)
        assertEquals(FieldProblem.PasswordsDiffer, state.confirmProblem)
        assertTrue(account.calls.isEmpty())
    }

    @Test
    fun `changes the password`() {
        fill("old password", "new long password")
        viewModel.submit()
        assertTrue(viewModel.uiState.value.done)
        assertEquals(listOf("changePassword"), account.calls)
    }

    @Test
    fun `server errors are shown`() {
        account.nextError = AppError.InvalidCredentials
        fill("wrong password", "new long password")
        viewModel.submit()
        assertEquals(AppError.InvalidCredentials, viewModel.uiState.value.error)

        account.nextError = AppError.Validation(mapOf("newPassword" to "is too common"))
        viewModel.submit()
        assertEquals("is too common", viewModel.uiState.value.newServerMessage)

        val unknown = AppError.Validation(mapOf("" to "Unrecognized key"))
        account.nextError = unknown
        viewModel.submit()
        assertEquals(unknown, viewModel.uiState.value.error)
    }
}
