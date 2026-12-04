package io.github.ezraanugrah.meetly.core.data

import io.github.ezraanugrah.meetly.core.datastore.UserPreferencesStore
import io.github.ezraanugrah.meetly.core.domain.PreferencesRepository
import kotlinx.coroutines.flow.Flow
import javax.inject.Inject

class DefaultPreferencesRepository @Inject constructor(
    private val store: UserPreferencesStore,
) : PreferencesRepository {
    override val onboardingSeen: Flow<Boolean> = store.onboardingSeen

    override suspend fun setOnboardingSeen() = store.setOnboardingSeen()
}
