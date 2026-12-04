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

// Opt-in end-to-end test (LiveApiSmokeTest) against a running API, never in CI:
// ./gradlew :core:data:testDebugUnitTest --tests '*LiveApiSmokeTest' -Pmeetly.liveApiUrl=http://localhost:3000/v1/
val liveApiUrl: String = providers.gradleProperty("meetly.liveApiUrl").getOrElse("")
tasks.withType<Test>().configureEach {
    inputs.property("meetly.liveApiUrl", liveApiUrl)
    systemProperty("meetly.liveApiUrl", liveApiUrl)
    // A live run talks to a server, so it is never "up to date".
    if (liveApiUrl.isNotEmpty()) outputs.upToDateWhen { false }
}
