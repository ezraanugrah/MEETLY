plugins {
    alias(libs.plugins.meetly.android.feature)
}

android {
    namespace = "io.github.ezraanugrah.meetly.feature.home"
}

dependencies {
    implementation(projects.core.domain)
    testImplementation(projects.core.testing)
}
