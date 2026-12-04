plugins {
    alias(libs.plugins.meetly.android.library)
    alias(libs.plugins.meetly.android.hilt)
}

android {
    namespace = "io.github.ezraanugrah.meetly.core.data"
}

dependencies {
    api(projects.core.domain)
    implementation(projects.core.network)
    implementation(projects.core.datastore)
    implementation(libs.kotlinx.serialization.json)

    testImplementation(libs.okhttp.mockwebserver)
    testImplementation(libs.kotlinx.coroutines.test)
}
