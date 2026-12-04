package io.github.ezraanugrah.meetly.feature.auth

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import io.github.ezraanugrah.meetly.core.domain.FieldProblem
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.SessionState
import io.github.ezraanugrah.meetly.core.testing.FakeAuthRepository
import io.github.ezraanugrah.meetly.core.testing.MainDispatcherRule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class RegisterViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val auth = FakeAuthRepository()
    private val viewModel = RegisterViewModel(auth)

    private fun fill(name: String, email: String, password: String, confirm: String = password) {
        viewModel.name.setTextAndPlaceCursorAtEnd(name)
        viewModel.email.setTextAndPlaceCursorAtEnd(email)
        viewModel.password.setTextAndPlaceCursorAtEnd(password)
        viewModel.confirm.setTextAndPlaceCursorAtEnd(confirm)
    }

    @Test
    fun `checks every field before calling the server`() {
        fill(name = "  ", email = "ana@", password = "short", confirm = "other")
        viewModel.submit()
        val state = viewModel.uiState.value
        assertEquals(FieldProblem.Required, state.nameProblem)
        assertEquals(FieldProblem.InvalidEmail, state.emailProblem)
        assertEquals(FieldProblem.PasswordTooShort, state.passwordProblem)
        assertEquals(FieldProblem.PasswordsDiffer, state.confirmProblem)
        assertTrue(auth.calls.isEmpty())
    }

    @Test
    fun `creates the account and signs in`() {
        fill("Ana Putri", "ana@example.test", "kopi susu gula aren")
        viewModel.submit()
        assertEquals(listOf("register:ana@example.test:Ana Putri"), auth.calls)
        assertTrue(auth.sessionState.value is SessionState.SignedIn)
    }

    @Test
    fun `server field reasons go under their fields`() {
        auth.nextError = AppError.Validation(mapOf("password" to "is too common"))
        fill("Ana Putri", "ana@example.test", "password123")
        viewModel.submit()
        val state = viewModel.uiState.value
        assertEquals(mapOf("password" to "is too common"), state.serverFieldMessages)
        assertNull(state.error)
    }

    @Test
    fun `a server reason for no known field gets the general message`() {
        val unknown = AppError.Validation(mapOf("" to "Unrecognized key"))
        auth.nextError = unknown
        fill("Ana Putri", "ana@example.test", "kopi susu gula aren")
        viewModel.submit()
        assertEquals(unknown, viewModel.uiState.value.error)
    }

    @Test
    fun `a taken email is a form error`() {
        auth.nextError = AppError.EmailTaken
        fill("Ana Putri", "ana@example.test", "kopi susu gula aren")
        viewModel.submit()
        assertEquals(AppError.EmailTaken, viewModel.uiState.value.error)
        assertEquals(SessionState.SignedOut, auth.sessionState.value)
    }
}
