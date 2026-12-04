plugins {
    alias(libs.plugins.meetly.android.library)
    alias(libs.plugins.meetly.android.hilt)
    alias(libs.plugins.kotlin.serialization)
}

// API base URL. Default: the owner's Vercel trial. Override for a local server, e.g.
// `./gradlew assembleDebug -Pmeetly.apiBaseUrl=http://10.0.2.2:3000/v1/` (emulator).
val apiBaseUrl: String = providers.gradleProperty("meetly.apiBaseUrl")
    .orElse("https://meetly-tawny-one.vercel.app/v1/")
    .get()
require(apiBaseUrl.endsWith("/")) { "meetly.apiBaseUrl must end with '/'" }

android {
    namespace = "io.github.ezraanugrah.meetly.core.network"
    buildFeatures { buildConfig = true }
    defaultConfig {
        buildConfigField("String", "API_BASE_URL", "\"$apiBaseUrl\"")
    }
}

dependencies {
    api(libs.okhttp)
    api(libs.retrofit)
    implementation(libs.retrofit.converter.kotlinx.serialization)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.core)

    testImplementation(libs.okhttp.mockwebserver)
    testImplementation(libs.kotlinx.coroutines.test)
}
