package io.github.ezraanugrah.meetly.core.datastore

import androidx.datastore.core.DataStoreFactory
import com.google.crypto.tink.Aead
import com.google.crypto.tink.KeyTemplates
import com.google.crypto.tink.KeysetHandle
import com.google.crypto.tink.RegistryConfiguration
import com.google.crypto.tink.aead.AeadConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.GeneralSecurityException

class SessionStoreTest {
    @get:Rule val folder = TemporaryFolder()

    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())

    @After
    fun tearDown() = scope.cancel()

    /** Real AES-256-GCM, with an in-memory key instead of the Android Keystore. */
    private fun tinkCipher(): SessionCipher {
        AeadConfig.register()
        val aead = KeysetHandle.generateNew(KeyTemplates.get("AES256_GCM"))
            .getPrimitive(RegistryConfiguration.get(), Aead::class.java)
        return AeadSessionCipher { aead }
    }

    private fun store(file: File, cipher: SessionCipher) = DataStoreSessionStore(
        DataStoreFactory.create(serializer = SessionSerializer(cipher), scope = scope, produceFile = { file }),
    )

    private val session = StoredSession(
        accessToken = "eyJ.access.token",
        accessTokenExpiresAtMillis = 1_000,
        refreshToken = "rt_secret_refresh_token",
        refreshTokenExpiresAtMillis = 2_000,
        subjectType = "user",
        user = StoredUser("u1", "ana@example.test", "Ana Putri", null, true, emptyList()),
    )

    @Test
    fun savesReadsUpdatesAndClearsTheSession() = runBlocking {
        val store = store(folder.newFile("session.enc"), tinkCipher())
        assertNull(store.current())

        store.save(session)
        assertEquals(session, store.current())

        store.update { it.copy(accessToken = "new-access") }
        assertEquals("new-access", store.current()?.accessToken)

        store.clear()
        assertNull(store.current())
        // Updating a missing session keeps it missing.
        store.update { it.copy(accessToken = "x") }
        assertNull(store.current())
    }

    @Test
    fun theFileOnDiskIsEncrypted() = runBlocking {
        val file = folder.newFile("session.enc")
        store(file, tinkCipher()).save(session)
        val raw = file.readBytes().decodeToString()
        assertFalse(raw.contains("rt_secret_refresh_token"))
        assertFalse(raw.contains("ana@example.test"))
    }

    @Test
    fun aFileThatCannotBeDecryptedReadsAsSignedOut() = runBlocking {
        val file = folder.newFile("session.enc")
        store(file, tinkCipher()).save(session)
        // Another key, as after the Keystore key was lost: signed out instead of a crash.
        val serializer = SessionSerializer(tinkCipher())
        assertNull(serializer.readFrom(ByteArrayInputStream(file.readBytes())).session)
        assertNull(serializer.readFrom(ByteArrayInputStream("garbage".toByteArray())).session)
        assertNull(serializer.readFrom(ByteArrayInputStream(ByteArray(0))).session)
    }

    @Test
    fun serializerRoundTrip() = runBlocking {
        val serializer = SessionSerializer(tinkCipher())
        val out = ByteArrayOutputStream()
        serializer.writeTo(SessionFile(session), out)
        assertEquals(session, serializer.readFrom(ByteArrayInputStream(out.toByteArray())).session)
    }

    @Test
    fun aeadCipherDetectsTampering() {
        val cipher = tinkCipher()
        val plain = "hello".encodeToByteArray()
        val sealed = cipher.encrypt(plain)
        assertArrayEquals(plain, cipher.decrypt(sealed))
        sealed[sealed.size - 1] = (sealed.last().toInt() xor 1).toByte()
        assertThrows(GeneralSecurityException::class.java) { cipher.decrypt(sealed) }
    }
}
