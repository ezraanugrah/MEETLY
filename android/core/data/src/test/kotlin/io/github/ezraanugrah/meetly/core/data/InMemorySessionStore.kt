package io.github.ezraanugrah.meetly.core.data

import io.github.ezraanugrah.meetly.core.datastore.SessionStore
import io.github.ezraanugrah.meetly.core.datastore.StoredSession
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow

/** Session store in memory (the real one needs the Android Keystore). */
internal class InMemorySessionStore : SessionStore {
    private val state = MutableStateFlow<StoredSession?>(null)
    override val session: Flow<StoredSession?> = state

    override suspend fun current(): StoredSession? = state.value

    override suspend fun save(session: StoredSession) {
        state.value = session
    }

    override suspend fun update(transform: (StoredSession) -> StoredSession) {
        state.value = state.value?.let(transform)
    }

    override suspend fun clear() {
        state.value = null
    }
}
