package io.github.ezraanugrah.meetly.core.datastore

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import javax.inject.Inject
import javax.inject.Singleton

/** Non-secret preferences. (Language is stored by AppCompat's per-app language support.) */
@Singleton
class UserPreferencesStore @Inject constructor(
    private val dataStore: DataStore<Preferences>,
) {
    val onboardingSeen: Flow<Boolean> = dataStore.data.map { it[ONBOARDING_SEEN] ?: false }

    suspend fun setOnboardingSeen() {
        dataStore.edit { it[ONBOARDING_SEEN] = true }
    }

    private companion object {
        val ONBOARDING_SEEN = booleanPreferencesKey("onboarding_seen")
    }
}
