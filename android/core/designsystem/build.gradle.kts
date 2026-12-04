plugins {
    alias(libs.plugins.meetly.android.library)
    alias(libs.plugins.meetly.android.compose)
}

android {
    namespace = "io.github.ezraanugrah.meetly.core.designsystem"
}

dependencies {
    implementation(projects.core.model)
    // Per-app language switching (LanguageToggle).
    implementation(libs.androidx.appcompat)
}
