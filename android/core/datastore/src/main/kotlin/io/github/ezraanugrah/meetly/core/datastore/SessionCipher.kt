package io.github.ezraanugrah.meetly.core.datastore

import android.content.Context
import com.google.crypto.tink.Aead
import com.google.crypto.tink.KeyTemplates
import com.google.crypto.tink.RegistryConfiguration
import com.google.crypto.tink.aead.AeadConfig
import com.google.crypto.tink.integration.android.AndroidKeysetManager

/** Encrypts the session file. Replaced by a fake in JVM tests (no Android Keystore there). */
interface SessionCipher {
    fun encrypt(plaintext: ByteArray): ByteArray

    fun decrypt(ciphertext: ByteArray): ByteArray
}

/** AES-256-GCM through Tink; the file name is bound as associated data. */
class AeadSessionCipher(aeadProvider: () -> Aead) : SessionCipher {
    private val aead by lazy(aeadProvider)

    override fun encrypt(plaintext: ByteArray): ByteArray = aead.encrypt(plaintext, ASSOCIATED_DATA)

    override fun decrypt(ciphertext: ByteArray): ByteArray = aead.decrypt(ciphertext, ASSOCIATED_DATA)

    private companion object {
        val ASSOCIATED_DATA = "meetly-session-v1".encodeToByteArray()
    }
}

/**
 * The Tink keyset lives in app-private shared preferences, itself encrypted by a master key
 * in the Android Keystore that never leaves the device (docs/SECURITY.md §7). Jetpack Security
 * Crypto is deprecated and not used. Both files are excluded from backups.
 */
internal fun androidKeystoreAead(context: Context): Aead {
    AeadConfig.register()
    return AndroidKeysetManager.Builder()
        .withSharedPref(context, "meetly_session_keyset", "meetly_crypto")
        .withKeyTemplate(KeyTemplates.get("AES256_GCM"))
        .withMasterKeyUri("android-keystore://meetly_session_master_key")
        .build()
        .keysetHandle
        .getPrimitive(RegistryConfiguration.get(), Aead::class.java)
}
