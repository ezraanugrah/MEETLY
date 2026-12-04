package io.github.ezraanugrah.meetly.feature.auth

import androidx.compose.foundation.text.input.TextFieldState
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.ezraanugrah.meetly.core.domain.AuthRepository
import io.github.ezraanugrah.meetly.core.domain.CredentialRules
import io.github.ezraanugrah.meetly.core.domain.FieldProblem
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.AppResult
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class RegisterUiState(
    val nameProblem: FieldProblem? = null,
    val emailProblem: FieldProblem? = null,
    val passwordProblem: FieldProblem? = null,
    /** The server's reason for a field (English), e.g. "too common"; shown translated. */
    val serverFieldMessages: Map<String, String> = emptyMap(),
    val confirmProblem: FieldProblem? = null,
    val loading: Boolean = false,
    val error: AppError? = null,
) {
    val hasFieldProblems: Boolean
        get() = nameProblem != null || emailProblem != null || passwordProblem != null || confirmProblem != null
}

/** Create an account with email and password (FR-AUTH-01). Success signs the person in. */
@HiltViewModel
class RegisterViewModel @Inject constructor(
    private val auth: AuthRepository,
) : ViewModel() {
    val name = TextFieldState()
    val email = TextFieldState()
    val password = TextFieldState()
    val confirm = TextFieldState()

    private val state = MutableStateFlow(RegisterUiState())
    val uiState: StateFlow<RegisterUiState> = state.asStateFlow()

    fun submit() {
        if (state.value.loading) return
        val nameValue = name.text.toString()
        val emailValue = email.text.toString()
        val passwordValue = password.text.toString()
        val checked = RegisterUiState(
            nameProblem = CredentialRules.displayName(nameValue),
            emailProblem = CredentialRules.email(emailValue),
            passwordProblem = CredentialRules.newPassword(passwordValue),
            confirmProblem = CredentialRules.passwordConfirmation(passwordValue, confirm.text.toString()),
        )
        if (checked.hasFieldProblems) {
            state.value = checked
            return
        }
        viewModelScope.launch {
            state.value = RegisterUiState(loading = true)
            state.value = when (val result = auth.register(emailValue, passwordValue, nameValue)) {
                is AppResult.Success -> RegisterUiState()
                is AppResult.Failure -> when (val error = result.error) {
                    // Reasons for our fields go under them; anything else gets the general message.
                    is AppError.Validation -> RegisterUiState(
                        serverFieldMessages = error.fields,
                        error = error.takeIf { error.fields.keys.none { it in FORM_FIELDS } },
                    )
                    else -> RegisterUiState(error = error)
                }
            }
        }
    }

    fun errorShown() = state.update { it.copy(error = null) }

    private companion object {
        /** Field names in the API's `VALIDATION_FAILED` errors that this form shows. */
        val FORM_FIELDS = setOf("displayName", "email", "password")
    }
}
