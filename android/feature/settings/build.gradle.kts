plugins {
    alias(libs.plugins.meetly.android.feature)
}

android {
    namespace = "io.github.ezraanugrah.meetly.feature.settings"
}

dependencies {
    implementation(projects.core.domain)
    implementation(projects.core.ui)
    testImplementation(projects.core.testing)
}
