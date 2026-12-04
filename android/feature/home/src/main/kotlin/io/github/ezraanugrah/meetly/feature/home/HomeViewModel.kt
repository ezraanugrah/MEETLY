package io.github.ezraanugrah.meetly.feature.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.ezraanugrah.meetly.core.domain.AccountRepository
import io.github.ezraanugrah.meetly.core.domain.AuthRepository
import io.github.ezraanugrah.meetly.core.model.SessionState
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import javax.inject.Inject

/**
 * Dashboard state. The name comes from the signed-in account (FR-AUTH-04). Meetings arrive with
 * the meetings API in Phase 3, so the list is empty until then: no sample meetings are shown.
 */
@HiltViewModel
class HomeViewModel @Inject constructor(
    auth: AuthRepository,
    account: AccountRepository,
    private val clock: Clock,
) : ViewModel() {
    val uiState: StateFlow<HomeUiState> = auth.session
        .map { session ->
            val name = when (session) {
                is SessionState.SignedIn -> session.user.displayName
                is SessionState.Guest -> session.displayName
                else -> ""
            }
            homeState(name, clock)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), homeState("", clock))

    init {
        // Keeps the name current and notices an account deleted on another device.
        viewModelScope.launch { account.refreshProfile() }
    }
}

internal fun homeState(displayName: String, clock: Clock): HomeUiState {
    val now = ZonedDateTime.now(clock)
    return HomeUiState(
        displayName = displayName.trim(),
        period = DayPeriod.at(now.hour),
        today = now.toLocalDate(),
        upcoming = emptyList(),
    )
}

/** State at a fixed time (08:30 in Jakarta), for previews and screenshots. */
fun previewHomeState(displayName: String = "Rina Kartika"): HomeUiState = homeState(
    displayName,
    Clock.fixed(Instant.parse("2026-12-04T01:30:00Z"), ZoneId.of("Asia/Jakarta")),
)
