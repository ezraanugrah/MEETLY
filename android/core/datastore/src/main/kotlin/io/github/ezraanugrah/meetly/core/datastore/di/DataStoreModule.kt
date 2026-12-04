package io.github.ezraanugrah.meetly.core.datastore.di

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.core.DataStoreFactory
import androidx.datastore.dataStoreFile
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.preferencesDataStoreFile
import dagger.Binds
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import io.github.ezraanugrah.meetly.core.datastore.AeadSessionCipher
import io.github.ezraanugrah.meetly.core.datastore.DataStoreSessionStore
import io.github.ezraanugrah.meetly.core.datastore.SessionCipher
import io.github.ezraanugrah.meetly.core.datastore.SessionFile
import io.github.ezraanugrah.meetly.core.datastore.SessionSerializer
import io.github.ezraanugrah.meetly.core.datastore.SessionStore
import io.github.ezraanugrah.meetly.core.datastore.androidKeystoreAead
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object DataStoreModule {
    @Provides
    @Singleton
    fun provideSessionCipher(@ApplicationContext context: Context): SessionCipher =
        // Created on first use (DataStore reads on a background thread), not at injection.
        AeadSessionCipher { androidKeystoreAead(context) }

    @Provides
    @Singleton
    fun provideSessionDataStore(
        @ApplicationContext context: Context,
        cipher: SessionCipher,
    ): DataStore<SessionFile> = DataStoreFactory.create(
        serializer = SessionSerializer(cipher),
        produceFile = { context.dataStoreFile("session.enc") },
    )

    @Provides
    @Singleton
    fun providePreferencesDataStore(@ApplicationContext context: Context): DataStore<Preferences> =
        PreferenceDataStoreFactory.create(produceFile = { context.preferencesDataStoreFile("user_preferences") })
}

@Module
@InstallIn(SingletonComponent::class)
interface SessionStoreModule {
    @Binds
    fun bindSessionStore(store: DataStoreSessionStore): SessionStore
}
