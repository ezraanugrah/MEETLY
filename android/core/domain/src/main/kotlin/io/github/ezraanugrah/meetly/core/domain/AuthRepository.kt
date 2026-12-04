package io.github.ezraanugrah.meetly.core.domain

import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.model.SessionState
import io.github.ezraanugrah.meetly.core.model.User
import kotlinx.coroutines.flow.Flow

/** Signing in and out (docs/API_SPECIFICATION.md §3). */
interface AuthRepository {
    /** The current session; survives app restarts (FR-AUTH-04). */
    val session: Flow<SessionState>

    suspend fun register(email: String, password: String, displayName: String): AppResult<User>

    suspend fun login(email: String, password: String): AppResult<User>

    /** Ends this session on the server when reachable; the local session is always cleared. */
    suspend fun logout()

    /** Ends every session of the account (FR-AUTH-05), then this one locally. */
    suspend fun logoutAllDevices(): AppResult<Unit>
}

/** The signed-in user's own account (docs/API_SPECIFICATION.md §4). */
interface AccountRepository {
    /** Reloads the profile from the server and stores it for offline display. */
    suspend fun refreshProfile(): AppResult<User>

    suspend fun updateDisplayName(displayName: String): AppResult<User>

    /** Other sessions are signed out; this one stays (FR-AUTH-06). */
    suspend fun changePassword(currentPassword: String, newPassword: String): AppResult<Unit>

    /** Deletes the account (FR-ACC-01). `password` is required for accounts that have one. */
    suspend fun deleteAccount(password: String?): AppResult<Unit>
}

/** Small app preferences kept on the device. */
interface PreferencesRepository {
    val onboardingSeen: Flow<Boolean>

    suspend fun setOnboardingSeen()
}
