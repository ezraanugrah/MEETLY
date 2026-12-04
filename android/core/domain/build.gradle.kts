// Pure Kotlin: repository interfaces and rules shared by features (docs/ARCHITECTURE.md §4).
plugins {
    alias(libs.plugins.meetly.jvm.library)
}

dependencies {
    api(projects.core.model)
    api(libs.kotlinx.coroutines.core)
}
