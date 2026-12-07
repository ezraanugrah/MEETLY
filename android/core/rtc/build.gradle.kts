// Real-time calls: the only module that touches the LiveKit SDK (docs/ARCHITECTURE.md §4.3).
plugins {
    alias(libs.plugins.meetly.android.library)
    alias(libs.plugins.meetly.android.compose)
    alias(libs.plugins.meetly.android.hilt)
}

android {
    namespace = "io.github.ezraanugrah.meetly.core.rtc"
}

dependencies {
    api(projects.core.domain)
    implementation(projects.core.designsystem)
    implementation(libs.livekit.android)
    implementation(libs.androidx.core.ktx)
    implementation(libs.kotlinx.coroutines.core)

    testImplementation(libs.kotlinx.coroutines.test)
}
