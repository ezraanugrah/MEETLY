package io.github.ezraanugrah.meetly.core.domain

/** Why a field is not accepted yet. Screens turn these into translated messages. */
enum class FieldProblem {
    Required,
    InvalidEmail,
    PasswordTooShort,
    PasswordTooLong,
    NameTooLong,
    PasswordsDiffer,
}

/**
 * The same rules the API applies (docs/SECURITY.md §3), checked before sending so people get
 * instant feedback. The server stays the authority (e.g. for the common-password list).
 */
object CredentialRules {
    const val PASSWORD_MIN = 8
    const val PASSWORD_MAX = 128
    const val NAME_MAX = 60

    // Deliberately loose: one "@", something before it, a dot in the domain, no spaces.
    private val emailPattern = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")

    fun email(value: String): FieldProblem? {
        val email = value.trim()
        return when {
            email.isEmpty() -> FieldProblem.Required
            email.length > 254 || !emailPattern.matches(email) -> FieldProblem.InvalidEmail
            else -> null
        }
    }

    /** Length is counted in Unicode code points, like the server. */
    fun newPassword(value: String): FieldProblem? {
        val length = value.codePointCount(0, value.length)
        return when {
            value.isEmpty() -> FieldProblem.Required
            length < PASSWORD_MIN -> FieldProblem.PasswordTooShort
            length > PASSWORD_MAX -> FieldProblem.PasswordTooLong
            else -> null
        }
    }

    fun passwordConfirmation(password: String, confirmation: String): FieldProblem? =
        if (password != confirmation) FieldProblem.PasswordsDiffer else null

    fun displayName(value: String): FieldProblem? {
        val name = value.trim()
        return when {
            name.isEmpty() -> FieldProblem.Required
            name.codePointCount(0, name.length) > NAME_MAX -> FieldProblem.NameTooLong
            else -> null
        }
    }

    fun required(value: String): FieldProblem? = if (value.isEmpty()) FieldProblem.Required else null
}
