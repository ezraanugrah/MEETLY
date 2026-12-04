package io.github.ezraanugrah.meetly.feature.settings

import androidx.compose.foundation.text.input.TextFieldState
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.ezraanugrah.meetly.core.domain.AccountRepository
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

data class ChangePasswordUiState(
    val currentProblem: FieldProblem? = null,
    val newProblem: FieldProblem? = null,
    /** A server reason for the new password, e.g. "too common". */
    val newServerMessage: String? = null,
    val confirmProblem: FieldProblem? = null,
    val loading: Boolean = false,
    val error: AppError? = null,
    val done: Boolean = false,
)

/** Change password (FR-AUTH-06): needs the current one; other devices are signed out. */
@HiltViewModel
class ChangePasswordViewModel @Inject constructor(
    private val account: AccountRepository,
) : ViewModel() {
    // Passwords live only in memory, never in saved state.
    val current = TextFieldState()
    val new = TextFieldState()
    val confirm = TextFieldState()

    private val state = MutableStateFlow(ChangePasswordUiState())
    val uiState: StateFlow<ChangePasswordUiState> = state.asStateFlow()

    fun submit() {
        if (state.value.loading) return
        val currentValue = current.text.toString()
        val newValue = new.text.toString()
        val problems = ChangePasswordUiState(
            currentProblem = CredentialRules.required(currentValue),
            newProblem = CredentialRules.newPassword(newValue),
            confirmProblem = CredentialRules.passwordConfirmation(newValue, confirm.text.toString()),
        )
        if (problems.currentProblem != null || problems.newProblem != null || problems.confirmProblem != null) {
            state.value = problems
            return
        }
        viewModelScope.launch {
            state.value = ChangePasswordUiState(loading = true)
            state.value = when (val result = account.changePassword(currentValue, newValue)) {
                is AppResult.Success -> ChangePasswordUiState(done = true)
                is AppResult.Failure -> when (val error = result.error) {
                    is AppError.Validation -> error.fields["newPassword"]
                        ?.let { ChangePasswordUiState(newServerMessage = it) }
                        ?: ChangePasswordUiState(error = error)
                    else -> ChangePasswordUiState(error = error)
                }
            }
        }
    }

    fun errorShown() = state.update { it.copy(error = null) }
}
