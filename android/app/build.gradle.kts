import com.android.build.api.artifact.SingleArtifact

plugins {
    alias(libs.plugins.meetly.android.application)
    alias(libs.plugins.meetly.android.compose)
    alias(libs.plugins.meetly.android.hilt)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "io.github.ezraanugrah.meetly"

    defaultConfig {
        applicationId = "io.github.ezraanugrah.meetly"
        versionCode = 1
        versionName = "0.1.0"
    }

    buildFeatures {
        buildConfig = true
    }

    androidResources {
        // Builds the per-app language list (Android 13+ settings) from the translated resources.
        generateLocaleConfig = true
    }

    buildTypes {
        debug {
            // Debug and (later) release builds can be installed side by side.
            applicationIdSuffix = ".debug"
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
}

dependencies {
    implementation(projects.core.model)
    implementation(projects.core.designsystem)
    implementation(projects.core.data)
    implementation(projects.feature.onboarding)
    implementation(projects.feature.auth)
    implementation(projects.feature.home)

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.core.splashscreen)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.hilt.lifecycle.viewmodel.compose)
    implementation(libs.kotlinx.serialization.core)
}

// `./gradlew :app:exportDebugApk` copies the debug APK to <repository>/apk/ (gitignored),
// so the owner can take it from the project folder and install it on a phone.
val apkFolder = rootProject.layout.projectDirectory.dir("../apk")
val apkVersion = android.defaultConfig.versionName
androidComponents {
    onVariants(selector().withBuildType("debug")) { variant ->
        val apkDirectory = variant.artifacts.get(SingleArtifact.APK)
        val variantName = variant.name
        tasks.register<Copy>("export${variantName.replaceFirstChar(Char::uppercase)}Apk") {
            group = "meetly"
            description = "Copies the $variantName APK to the apk/ folder at the repository root."
            from(apkDirectory) { include("*.apk") }
            into(apkFolder)
            // Pattern form, not a closure: closures in build scripts break the configuration cache.
            rename(".*\\.apk", "Meetly-$apkVersion-$variantName.apk")
        }
    }
}
