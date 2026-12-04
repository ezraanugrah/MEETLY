package io.github.ezraanugrah.meetly.core.data

import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.model.AppResult
import io.github.ezraanugrah.meetly.core.network.problem
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import retrofit2.HttpException
import java.io.IOException

/** Runs an API call and turns failures into [AppError]s (problem `code` → error). */
internal suspend fun <T> apiCall(json: Json, block: suspend () -> T): AppResult<T> = try {
    AppResult.Success(block())
} catch (error: CancellationException) {
    throw error
} catch (error: HttpException) {
    AppResult.Failure(error.toAppError(json))
} catch (_: IOException) {
    AppResult.Failure(AppError.Network)
} catch (_: SerializationException) {
    AppResult.Failure(AppError.Network)
}

internal fun HttpException.toAppError(json: Json): AppError {
    val problem = problem(json)
    return when (problem?.code) {
        "INVALID_CREDENTIALS" -> AppError.InvalidCredentials
        "EMAIL_TAKEN" -> AppError.EmailTaken
        "RATE_LIMITED" -> AppError.RateLimited(
            problem.retryAfterSeconds ?: response()?.headers()?.get("Retry-After")?.toLongOrNull(),
        )
        "VALIDATION_FAILED" -> AppError.Validation(
            problem.errors.filter { it.field.isNotEmpty() }.associate { it.field to it.message },
        )
        "UNAUTHENTICATED" -> AppError.Unauthenticated
        "FORBIDDEN" ->
            if (problem.reason == "REAUTHENTICATION_REQUIRED") AppError.ReauthenticationRequired else AppError.Forbidden
        "NOT_CONFIGURED" -> AppError.NotConfigured
        else -> AppError.Unexpected(problem?.code, code())
    }
}
