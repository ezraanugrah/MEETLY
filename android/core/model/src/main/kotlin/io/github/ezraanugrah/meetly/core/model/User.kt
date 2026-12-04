package io.github.ezraanugrah.meetly.core.model

/** A signed-in Meetly account, as returned by `GET /v1/me`. */
data class User(
    val id: String,
    val email: String,
    val displayName: String,
    val avatarUrl: String?,
    /** False for accounts that only sign in with Google. */
    val hasPassword: Boolean,
    /** Linked sign-in providers, e.g. `google`. */
    val providers: List<String>,
)

/** Who is using the app right now. */
sealed interface SessionState {
    /** The stored session is still being read. */
    data object Loading : SessionState

    data object SignedOut : SessionState

    data class SignedIn(val user: User) : SessionState

    /** A guest session (name only, 24 hours), used to join one meeting. */
    data class Guest(val displayName: String) : SessionState
}
