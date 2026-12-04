package io.github.ezraanugrah.meetly.core.testing

import io.github.ezraanugrah.meetly.core.domain.AccountRepository
import io.github.ezraanugrah.meetly.core.domain.AuthRepository
import io.github.ezraanugrah.meetly.core.domain.PreferencesRepository
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.model.SessionState
import io.github.ezraanugrah.meetly.core.model.User
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow

val sampleUser = User(
    id = "u1",
    email = "rina@example.test",
    displayName = "Rina Kartika",
    avatarUrl = null,
    hasPassword = true,
    providers = emptyList(),
)

/** In-memory [AuthRepository]: set [nextError] to make the next call fail. */
class FakeAuthRepository(initial: SessionState = SessionState.SignedOut) : AuthRepository {
    val sessionState = MutableStateFlow(initial)
    override val session: Flow<SessionState> = sessionState

    var nextError: AppError? = null
    val calls = mutableListOf<String>()

    override suspend fun register(email: String, password: String, displayName: String): AppResult<User> {
        calls += "register:$email:$displayName"
        return signIn(sampleUser.copy(email = email, displayName = displayName))
    }

    override suspend fun login(email: String, password: String): AppResult<User> {
        calls += "login:$email"
        return signIn(sampleUser.copy(email = email))
    }

    override suspend fun logout() {
        calls += "logout"
        sessionState.value = SessionState.SignedOut
    }

    override suspend fun logoutAllDevices(): AppResult<Unit> {
        calls += "logoutAll"
        return failOr { sessionState.value = SessionState.SignedOut }
    }

    private fun signIn(user: User): AppResult<User> {
        nextError?.let { nextError = null; return AppResult.Failure(it) }
        sessionState.value = SessionState.SignedIn(user)
        return AppResult.Success(user)
    }

    private fun failOr(action: () -> Unit): AppResult<Unit> {
        nextError?.let { nextError = null; return AppResult.Failure(it) }
        action()
        return AppResult.Success(Unit)
    }
}

/** In-memory [AccountRepository] that keeps [FakeAuthRepository]'s session in step. */
class FakeAccountRepository(private val auth: FakeAuthRepository) : AccountRepository {
    var nextError: AppError? = null
    val calls = mutableListOf<String>()

    private fun current(): User? = (auth.sessionState.value as? SessionState.SignedIn)?.user

    override suspend fun refreshProfile(): AppResult<User> {
        calls += "refreshProfile"
        nextError?.let { nextError = null; return AppResult.Failure(it) }
        return current()?.let { AppResult.Success(it) } ?: AppResult.Failure(AppError.Unauthenticated)
    }

    override suspend fun updateDisplayName(displayName: String): AppResult<User> {
        calls += "updateDisplayName:$displayName"
        nextError?.let { nextError = null; return AppResult.Failure(it) }
        val updated = current()?.copy(displayName = displayName) ?: return AppResult.Failure(AppError.Unauthenticated)
        auth.sessionState.value = SessionState.SignedIn(updated)
        return AppResult.Success(updated)
    }

    override suspend fun changePassword(currentPassword: String, newPassword: String): AppResult<Unit> {
        calls += "changePassword"
        nextError?.let { nextError = null; return AppResult.Failure(it) }
        return AppResult.Success(Unit)
    }

    override suspend fun deleteAccount(password: String?): AppResult<Unit> {
        calls += "deleteAccount:${password != null}"
        nextError?.let { nextError = null; return AppResult.Failure(it) }
        auth.sessionState.value = SessionState.SignedOut
        return AppResult.Success(Unit)
    }
}

class FakePreferencesRepository(seen: Boolean = false) : PreferencesRepository {
    private val state = MutableStateFlow(seen)
    override val onboardingSeen: Flow<Boolean> = state

    override suspend fun setOnboardingSeen() {
        state.value = true
    }
}
