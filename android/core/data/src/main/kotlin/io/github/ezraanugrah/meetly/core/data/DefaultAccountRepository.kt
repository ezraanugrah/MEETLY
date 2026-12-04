package io.github.ezraanugrah.meetly.core.data

import io.github.ezraanugrah.meetly.core.datastore.SessionStore
import io.github.ezraanugrah.meetly.core.domain.AccountRepository
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.model.User
import io.github.ezraanugrah.meetly.core.network.MeetlyApi
import io.github.ezraanugrah.meetly.core.network.model.ChangePasswordRequest
import io.github.ezraanugrah.meetly.core.network.model.DeleteMeRequest
import io.github.ezraanugrah.meetly.core.network.model.UpdateMeRequest
import io.github.ezraanugrah.meetly.core.network.model.UserDto
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DefaultAccountRepository @Inject constructor(
    private val api: MeetlyApi,
    private val sessions: SessionStore,
    private val json: Json,
) : AccountRepository {
    override suspend fun refreshProfile(): AppResult<User> = storeProfile { api.me() }

    override suspend fun updateDisplayName(displayName: String): AppResult<User> =
        storeProfile { api.updateMe(UpdateMeRequest(displayName = displayName.trim())) }

    override suspend fun changePassword(currentPassword: String, newPassword: String): AppResult<Unit> =
        apiCall(json) { api.changePassword(ChangePasswordRequest(currentPassword, newPassword)) }

    override suspend fun deleteAccount(password: String?): AppResult<Unit> {
        val result = apiCall(json) { api.deleteMe(DeleteMeRequest(password)) }
        if (result is AppResult.Success) sessions.clear()
        return result
    }

    private suspend fun storeProfile(call: suspend () -> UserDto): AppResult<User> =
        when (val result = apiCall(json, call)) {
            is AppResult.Success -> {
                val stored = result.value.toStored()
                sessions.update { it.copy(user = stored) }
                AppResult.Success(stored.toModel())
            }
            is AppResult.Failure -> {
                // The account no longer exists or the session ended elsewhere.
                if (result.error == AppError.Unauthenticated) sessions.clear()
                result
            }
        }
}
