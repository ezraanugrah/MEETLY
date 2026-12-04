package io.github.ezraanugrah.meetly.di

import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import java.time.Clock

@Module
@InstallIn(SingletonComponent::class)
object AppModule {
    /** Injected instead of calling `now()` directly, so time-based logic is testable. */
    @Provides
    fun provideClock(): Clock = Clock.systemDefaultZone()
}
