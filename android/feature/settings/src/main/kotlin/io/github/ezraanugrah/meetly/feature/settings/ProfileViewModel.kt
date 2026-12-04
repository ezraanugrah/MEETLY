package io.github.ezraanugrah.meetly.feature.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.ezraanugrah.meetly.core.domain.AccountRepository
import io.github.ezraanugrah.meetly.core.domain.AuthRepository
import io.github.ezraanugrah.meetly.core.domain.CredentialRules
import io.github.ezraanugrah.meetly.core.domain.FieldProblem
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.model.SessionState
import io.github.ezraanugrah.meetly.core.model.User
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** Which dialog is open on the profile screen. */
enum class ProfileDialog { EditName, SignOutAll, DeleteAccount }

/** One-off confirmation shown in a snackbar. */
enum class ProfileNotice { NameUpdated }

data class ProfileUiState(
    val user: User? = null,
    val dialog: ProfileDialog? = null,
    val busy: Boolean = false,
    val nameProblem: FieldProblem? = null,
    val error: AppError? = null,
    val notice: ProfileNotice? = null,
)

private data class ProfileLocalState(
    val dialog: ProfileDialog? = null,
    val busy: Boolean = false,
    val nameProblem: FieldProblem? = null,
    val error: AppError? = null,
    val notice: ProfileNotice? = null,
)

/**
 * Profile and account actions (FR-AUTH-05, FR-ACC-01). Signing out or deleting the account
 * ends the session; the app's navigation then returns to the welcome screen by itself.
 */
@HiltViewModel
class ProfileViewModel @Inject constructor(
    private val auth: AuthRepository,
    private val account: AccountRepository,
) : ViewModel() {
    private val local = MutableStateFlow(ProfileLocalState())

    val uiState: StateFlow<ProfileUiState> = combine(auth.session, local) { session, l ->
        ProfileUiState(
            user = (session as? SessionState.SignedIn)?.user,
            dialog = l.dialog,
            busy = l.busy,
            nameProblem = l.nameProblem,
            error = l.error,
            notice = l.notice,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ProfileUiState())

    init {
        viewModelScope.launch { account.refreshProfile() }
    }

    fun open(dialog: ProfileDialog) = local.update { it.copy(dialog = dialog, error = null, nameProblem = null) }

    fun dismissDialog() = local.update { if (it.busy) it else it.copy(dialog = null, error = null, nameProblem = null) }

    fun noticeShown() = local.update { it.copy(notice = null) }

    fun errorShown() = local.update { if (it.dialog == null) it.copy(error = null) else it }

    fun saveName(name: String) {
        val problem = CredentialRules.displayName(name)
        if (problem != null) {
            local.update { it.copy(nameProblem = problem) }
            return
        }
        run({ account.updateDisplayName(name) }) {
            local.update { it.copy(dialog = null, notice = ProfileNotice.NameUpdated) }
        }
    }

    fun signOut() {
        viewModelScope.launch {
            local.update { it.copy(busy = true) }
            auth.logout()
            local.update { it.copy(busy = false) }
        }
    }

    fun signOutAllDevices() = run({ auth.logoutAllDevices() }) { local.update { it.copy(dialog = null) } }

    /** [password] is required when the account has one (the dialog asks for it). */
    fun deleteAccount(password: String?) = run({ account.deleteAccount(password) }) {
        local.update { it.copy(dialog = null) }
    }

    private fun <T> run(call: suspend () -> AppResult<T>, onSuccess: () -> Unit) {
        if (local.value.busy) return
        viewModelScope.launch {
            local.update { it.copy(busy = true, error = null) }
            when (val result = call()) {
                is AppResult.Success -> {
                    local.update { it.copy(busy = false) }
                    onSuccess()
                }
                is AppResult.Failure -> local.update { it.copy(busy = false, error = result.error) }
            }
        }
    }
}
