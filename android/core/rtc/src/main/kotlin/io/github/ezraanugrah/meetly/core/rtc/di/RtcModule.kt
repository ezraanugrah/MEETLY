package io.github.ezraanugrah.meetly.core.rtc.di

import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import io.github.ezraanugrah.meetly.core.domain.MeetingSession
import io.github.ezraanugrah.meetly.core.rtc.LiveKitMeetingSession

@Module
@InstallIn(SingletonComponent::class)
interface RtcModule {
    /** The real call; `FakeMeetingSession` is only ever used in tests and previews. */
    @Binds
    fun bindMeetingSession(session: LiveKitMeetingSession): MeetingSession
}
