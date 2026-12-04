package io.github.ezraanugrah.meetly.core.datastore

import androidx.datastore.core.DataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import javax.inject.Inject
import javax.inject.Singleton

/** The encrypted session on this device. */
interface SessionStore {
    /** Emits the stored session, or `null` when signed out. */
    val session: Flow<StoredSession?>

    suspend fun current(): StoredSession?

    suspend fun save(session: StoredSession)

    /** Applies [transform] to the current session, if any (e.g. new tokens or profile). */
    suspend fun update(transform: (StoredSession) -> StoredSession)

    suspend fun clear()
}

@Singleton
class DataStoreSessionStore @Inject constructor(
    private val dataStore: DataStore<SessionFile>,
) : SessionStore {
    override val session: Flow<StoredSession?> = dataStore.data.map { it.session }

    // DataStore keeps the decrypted value in memory after the first read.
    override suspend fun current(): StoredSession? = session.first()

    override suspend fun save(session: StoredSession) {
        dataStore.updateData { SessionFile(session) }
    }

    override suspend fun update(transform: (StoredSession) -> StoredSession) {
        dataStore.updateData { file -> SessionFile(file.session?.let(transform)) }
    }

    override suspend fun clear() {
        dataStore.updateData { SessionFile() }
    }
}
