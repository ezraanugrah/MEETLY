package io.github.ezraanugrah.meetly.core.data.di

import android.os.Build
import dagger.Binds
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import io.github.ezraanugrah.meetly.core.data.DefaultAccountRepository
import io.github.ezraanugrah.meetly.core.data.DefaultAuthRepository
import io.github.ezraanugrah.meetly.core.data.DefaultMeetingRepository
import io.github.ezraanugrah.meetly.core.data.DefaultPreferencesRepository
import io.github.ezraanugrah.meetly.core.data.DeviceLabel
import io.github.ezraanugrah.meetly.core.data.SessionTokenStore
import io.github.ezraanugrah.meetly.core.domain.AccountRepository
import io.github.ezraanugrah.meetly.core.domain.AuthRepository
import io.github.ezraanugrah.meetly.core.domain.MeetingRepository
import io.github.ezraanugrah.meetly.core.domain.PreferencesRepository
import io.github.ezraanugrah.meetly.core.network.TokenStore

@Module
@InstallIn(SingletonComponent::class)
interface DataModule {
    @Binds
    fun bindAuthRepository(repository: DefaultAuthRepository): AuthRepository

    @Binds
    fun bindAccountRepository(repository: DefaultAccountRepository): AccountRepository

    @Binds
    fun bindMeetingRepository(repository: DefaultMeetingRepository): MeetingRepository

    @Binds
    fun bindPreferencesRepository(repository: DefaultPreferencesRepository): PreferencesRepository

    @Binds
    fun bindTokenStore(store: SessionTokenStore): TokenStore
}

@Module
@InstallIn(SingletonComponent::class)
object DeviceModule {
    /** Sent at sign-in and shown later in "signed-in devices", e.g. "Google Pixel 8". */
    @Provides
    @DeviceLabel
    fun provideDeviceLabel(): String =
        listOfNotNull(Build.MANUFACTURER, Build.MODEL)
            .filter { it.isNotBlank() && it != "unknown" }
            .distinct()
            .joinToString(" ")
            .ifBlank { "Android" }
            .take(80)
}
