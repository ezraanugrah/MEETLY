// Meetings on Android: new meeting, join, pre-join, waiting room and the meeting room (Phase 4).
plugins {
    alias(libs.plugins.meetly.android.feature)
}

android {
    namespace = "io.github.ezraanugrah.meetly.feature.meeting"
}

dependencies {
    implementation(projects.core.domain)
    implementation(projects.core.ui)
    // Only for ParticipantVideo; the call itself is reached through MeetingSession.
    implementation(projects.core.rtc)
    // Permission requests and the Back button.
    implementation(libs.androidx.activity.compose)
    testImplementation(projects.core.testing)
}
