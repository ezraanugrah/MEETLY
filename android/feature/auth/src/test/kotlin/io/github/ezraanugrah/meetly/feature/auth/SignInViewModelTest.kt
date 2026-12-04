package io.github.ezraanugrah.meetly.feature.auth

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import io.github.ezraanugrah.meetly.core.domain.FieldProblem
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.SessionState
import io.github.ezraanugrah.meetly.core.testing.FakeAuthRepository
import io.github.ezraanugrah.meetly.core.testing.MainDispatcherRule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class SignInViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val auth = FakeAuthRepository()
    private val viewModel = SignInViewModel(auth)

    private fun fill(email: String, password: String) {
        viewModel.email.setTextAndPlaceCursorAtEnd(email)
        viewModel.password.setTextAndPlaceCursorAtEnd(password)
    }

    @Test
    fun `checks the fields before calling the server`() {
        fill("not-an-email", "")
        viewModel.submit()
        val state = viewModel.uiState.value
        assertEquals(FieldProblem.InvalidEmail, state.emailProblem)
        assertEquals(FieldProblem.Required, state.passwordProblem)
        assertTrue(auth.calls.isEmpty())
    }

    @Test
    fun `signs in and the session changes`() {
        fill(" ana@example.test ", "kopi susu gula aren")
        viewModel.submit()
        assertEquals(listOf("login: ana@example.test "), auth.calls)
        assertTrue(auth.sessionState.value is SessionState.SignedIn)
        assertFalse(viewModel.uiState.value.loading)
        assertNull(viewModel.uiState.value.error)
    }

    @Test
    fun `a wrong password shows a form error that can be dismissed`() {
        auth.nextError = AppError.InvalidCredentials
        fill("ana@example.test", "wrong password")
        viewModel.submit()
        assertEquals(AppError.InvalidCredentials, viewModel.uiState.value.error)
        assertEquals(SessionState.SignedOut, auth.sessionState.value)

        viewModel.errorShown()
        assertNull(viewModel.uiState.value.error)
    }
}
