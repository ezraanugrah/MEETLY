package io.github.ezraanugrah.meetly.core.data

import io.github.ezraanugrah.meetly.core.datastore.SessionStore
import io.github.ezraanugrah.meetly.core.domain.AuthRepository
import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.model.SessionState
import io.github.ezraanugrah.meetly.core.model.User
import io.github.ezraanugrah.meetly.core.network.MeetlyApi
import io.github.ezraanugrah.meetly.core.network.model.LoginRequest
import io.github.ezraanugrah.meetly.core.network.model.LogoutRequest
import io.github.ezraanugrah.meetly.core.network.model.RegisterRequest
import io.github.ezraanugrah.meetly.core.network.model.SignedInDto
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.Json
import java.time.Clock
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DefaultAuthRepository @Inject constructor(
    private val api: MeetlyApi,
    private val sessions: SessionStore,
    private val json: Json,
    private val clock: Clock,
    @param:DeviceLabel private val deviceLabel: String,
) : AuthRepository {
    override val session: Flow<SessionState> =
        sessions.session.map { it.toSessionState(clock.millis()) }

    override suspend fun register(email: String, password: String, displayName: String): AppResult<User> =
        signIn {
            api.register(RegisterRequest(email.trim(), password, displayName.trim(), deviceLabel))
        }

    override suspend fun login(email: String, password: String): AppResult<User> =
        signIn { api.login(LoginRequest(email.trim(), password, deviceLabel)) }

    override suspend fun logout() {
        val refreshToken = sessions.current()?.refreshToken
        if (refreshToken != null) {
            // Best effort: offline sign-out still ends the session on this phone.
            apiCall(json) { api.logout(LogoutRequest(refreshToken)) }
        }
        sessions.clear()
    }

    override suspend fun logoutAllDevices(): AppResult<Unit> {
        val result = apiCall(json) { api.logoutAll() }
        if (result is AppResult.Success) sessions.clear()
        return result
    }

    private suspend fun signIn(call: suspend () -> SignedInDto): AppResult<User> {
        return when (val result = apiCall(json, call)) {
            is AppResult.Success -> {
                val signedIn = result.value
                sessions.save(signedIn.tokens.toUserSession(signedIn.user))
                AppResult.Success(signedIn.user.toStored().toModel())
            }
            is AppResult.Failure -> result
        }
    }

}
