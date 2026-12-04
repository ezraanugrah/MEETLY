package io.github.ezraanugrah.meetly.core.datastore

import androidx.datastore.core.Serializer
import kotlinx.serialization.json.Json
import java.io.InputStream
import java.io.OutputStream

/**
 * Reads and writes [SessionFile] as encrypted JSON. A file that cannot be decrypted (for
 * example after the Keystore key was lost) reads as "signed out" instead of crashing.
 */
class SessionSerializer(private val cipher: SessionCipher) : Serializer<SessionFile> {
    private val json = Json { ignoreUnknownKeys = true }

    override val defaultValue: SessionFile = SessionFile()

    override suspend fun readFrom(input: InputStream): SessionFile {
        val bytes = input.readBytes()
        if (bytes.isEmpty()) return defaultValue
        return try {
            json.decodeFromString(SessionFile.serializer(), cipher.decrypt(bytes).decodeToString())
        } catch (_: Exception) {
            defaultValue
        }
    }

    override suspend fun writeTo(t: SessionFile, output: OutputStream) {
        output.write(cipher.encrypt(json.encodeToString(SessionFile.serializer(), t).encodeToByteArray()))
    }
}
