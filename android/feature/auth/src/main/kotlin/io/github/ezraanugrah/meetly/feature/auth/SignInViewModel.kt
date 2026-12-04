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

data class SignInUiState(
    val emailProblem: FieldProblem? = null,
    val passwordProblem: FieldProblem? = null,
    val loading: Boolean = false,
    val error: AppError? = null,
)

/**
 * Email sign-in (FR-AUTH-02). On success the stored session changes and the app's navigation
 * moves to Home by itself, so this screen has no "done" state.
 */
@HiltViewModel
class SignInViewModel @Inject constructor(
    private val auth: AuthRepository,
) : ViewModel() {
    val email = TextFieldState()

    // The password lives only in memory, never in saved state.
    val password = TextFieldState()

    private val state = MutableStateFlow(SignInUiState())
    val uiState: StateFlow<SignInUiState> = state.asStateFlow()

    fun submit() {
        if (state.value.loading) return
        val emailValue = email.text.toString()
        val passwordValue = password.text.toString()
        val checked = SignInUiState(
            emailProblem = CredentialRules.email(emailValue),
            passwordProblem = CredentialRules.required(passwordValue),
        )
        if (checked.emailProblem != null || checked.passwordProblem != null) {
            state.value = checked
            return
        }
        viewModelScope.launch {
            state.value = SignInUiState(loading = true)
            state.value = when (val result = auth.login(emailValue, passwordValue)) {
                is AppResult.Success -> SignInUiState()
                is AppResult.Failure -> when (val error = result.error) {
                    is AppError.Validation -> SignInUiState(
                        emailProblem = error.fields["email"]?.let { FieldProblem.InvalidEmail },
                        error = error.takeIf { "email" !in it.fields },
                    )
                    else -> SignInUiState(error = error)
                }
            }
        }
    }

    fun errorShown() = state.update { it.copy(error = null) }
}
