package io.github.ezraanugrah.meetly

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.ezraanugrah.meetly.core.domain.AuthRepository
import io.github.ezraanugrah.meetly.core.domain.PreferencesRepository
import io.github.ezraanugrah.meetly.core.model.SessionState
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

sealed interface AppUiState {
    /** The stored session is still being read; the splash screen stays up. */
    data object Loading : AppUiState

    data class Ready(val signedIn: Boolean, val onboardingSeen: Boolean) : AppUiState
}

/**
 * Decides where the app starts and reacts when the session ends (sign out, account deleted,
 * refresh token refused). Guests count as signed out: guest sessions only exist inside a
 * meeting, which arrives in Phase 3.
 */
@HiltViewModel
class AppViewModel @Inject constructor(
    auth: AuthRepository,
    private val preferences: PreferencesRepository,
) : ViewModel() {
    val uiState: StateFlow<AppUiState> = combine(auth.session, preferences.onboardingSeen) { session, seen ->
        when (session) {
            SessionState.Loading -> AppUiState.Loading
            is SessionState.SignedIn -> AppUiState.Ready(signedIn = true, onboardingSeen = seen)
            else -> AppUiState.Ready(signedIn = false, onboardingSeen = seen)
        }
    }.stateIn(viewModelScope, SharingStarted.Eagerly, AppUiState.Loading)

    fun onboardingFinished() {
        viewModelScope.launch { preferences.setOnboardingSeen() }
    }
}
