package io.github.ezraanugrah.meetly.core.model

/** Outcome of a data operation: a value, or an [AppError] the UI can explain. */
sealed interface AppResult<out T> {
    data class Success<out T>(val value: T) : AppResult<T>

    data class Failure(val error: AppError) : AppResult<Nothing>
}

inline fun <T, R> AppResult<T>.map(transform: (T) -> R): AppResult<R> = when (this) {
    is AppResult.Success -> AppResult.Success(transform(value))
    is AppResult.Failure -> this
}

/**
 * Errors the app shows its own translated message for. They mirror the API's problem `code`s
 * (docs/API_SPECIFICATION.md §1); the server's English `detail` is never shown to users.
 */
sealed interface AppError {
    /** No connection, timeout or an unreadable response. */
    data object Network : AppError

    data object InvalidCredentials : AppError

    data object EmailTaken : AppError

    data class RateLimited(val retryAfterSeconds: Long?) : AppError

    /** Field name (`email`, `password`, …) → the server's reason, in English. */
    data class Validation(val fields: Map<String, String>) : AppError

    /** The session ended (expired, revoked or signed out elsewhere): sign in again. */
    data object Unauthenticated : AppError

    data object Forbidden : AppError

    /** The action needs a fresh sign-in (Google accounts deleting themselves). */
    data object ReauthenticationRequired : AppError

    /** The server lacks a setting for this feature (e.g. Google sign-in not set up yet). */
    data object NotConfigured : AppError

    data class Unexpected(val code: String?, val status: Int?) : AppError
}
