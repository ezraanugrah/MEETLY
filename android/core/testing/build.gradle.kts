// Test doubles and rules shared by feature tests (never shipped in the app).
plugins {
    alias(libs.plugins.meetly.jvm.library)
}

dependencies {
    api(projects.core.domain)
    api(libs.kotlinx.coroutines.test)
    api(libs.junit)
}
