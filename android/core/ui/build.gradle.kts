// Shared screen pieces: translated messages for errors and form problems.
plugins {
    alias(libs.plugins.meetly.android.library)
    alias(libs.plugins.meetly.android.compose)
}

android {
    namespace = "io.github.ezraanugrah.meetly.core.ui"
}

dependencies {
    api(projects.core.domain)
    implementation(projects.core.designsystem)
}
