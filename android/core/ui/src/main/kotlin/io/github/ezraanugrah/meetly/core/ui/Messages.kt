package io.github.ezraanugrah.meetly.core.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import io.github.ezraanugrah.meetly.core.domain.FieldProblem
import io.github.ezraanugrah.meetly.core.model.AppError

/** The message people see for an error, in the app's language (never the server's English). */
@Composable
fun AppError.message(): String = when (this) {
    AppError.Network -> stringResource(R.string.ui_error_network)
    AppError.InvalidCredentials -> stringResource(R.string.ui_error_invalid_credentials)
    AppError.EmailTaken -> stringResource(R.string.ui_error_email_taken)
    is AppError.RateLimited -> {
        val minutes = retryAfterSeconds?.let { ((it + 59) / 60).toInt().coerceAtLeast(1) }
        if (minutes == null) {
            stringResource(R.string.ui_error_rate_limited)
        } else {
            pluralStringResource(R.plurals.ui_error_rate_limited_minutes, minutes, minutes)
        }
    }
    is AppError.Validation -> stringResource(R.string.ui_error_validation)
    AppError.Unauthenticated -> stringResource(R.string.ui_error_unauthenticated)
    AppError.Forbidden -> stringResource(R.string.ui_error_forbidden)
    AppError.ReauthenticationRequired -> stringResource(R.string.ui_error_reauthentication)
    AppError.NotConfigured -> stringResource(R.string.ui_error_not_configured)
    is AppError.Unexpected -> stringResource(R.string.ui_error_unexpected)
    AppError.MeetingNotFound -> stringResource(R.string.ui_error_meeting_not_found)
    AppError.MeetingEnded -> stringResource(R.string.ui_error_meeting_ended)
    AppError.MeetingFull -> stringResource(R.string.ui_error_meeting_full)
    AppError.MeetingLocked -> stringResource(R.string.ui_error_meeting_locked)
    AppError.PasswordRequired -> stringResource(R.string.ui_error_password_required)
    AppError.PasswordInvalid -> stringResource(R.string.ui_error_password_invalid)
    AppError.JoinDenied -> stringResource(R.string.ui_error_join_denied)
    AppError.RemovedFromMeeting -> stringResource(R.string.ui_error_removed)
    AppError.CallServiceUnavailable -> stringResource(R.string.ui_error_call_unavailable)
}

@Composable
fun FieldProblem.message(): String = stringResource(
    when (this) {
        FieldProblem.Required -> R.string.ui_field_required
        FieldProblem.InvalidEmail -> R.string.ui_field_invalid_email
        FieldProblem.PasswordTooShort -> R.string.ui_field_password_too_short
        FieldProblem.PasswordTooLong -> R.string.ui_field_password_too_long
        FieldProblem.NameTooLong -> R.string.ui_field_name_too_long
        FieldProblem.PasswordsDiffer -> R.string.ui_field_passwords_differ
    },
)

/**
 * A field error from the server (`VALIDATION_FAILED`), translated. The server only sends
 * English reasons, so the known ones are recognised and the rest get a general message.
 */
@Composable
fun serverFieldMessage(serverMessage: String): String = stringResource(
    when {
        serverMessage.contains("common", ignoreCase = true) -> R.string.ui_field_password_too_common
        serverMessage.contains("email", ignoreCase = true) -> R.string.ui_field_invalid_email
        serverMessage.contains("at least 8", ignoreCase = true) -> R.string.ui_field_password_too_short
        else -> R.string.ui_field_check
    },
)
