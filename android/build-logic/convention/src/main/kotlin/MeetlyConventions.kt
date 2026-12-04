import com.android.build.api.dsl.ApplicationExtension
import com.android.build.api.dsl.LibraryExtension
import org.gradle.api.JavaVersion
import org.gradle.api.Project
import org.gradle.api.artifacts.MinimalExternalModuleDependency
import org.gradle.api.artifacts.VersionCatalog
import org.gradle.api.artifacts.VersionCatalogsExtension
import org.gradle.api.provider.Provider
import org.gradle.kotlin.dsl.getByType

/** SDK levels — see docs/ARCHITECTURE.md ADR-014. */
internal object MeetlySdk {
    const val COMPILE = 37
    const val COMPILE_MINOR = 2 // Compose 1.13 needs API 37 minor level 1 or newer
    const val TARGET = 36       // Google Play requirement since 2026-08-31
    const val MIN = 26
}

internal val JAVA_VERSION = JavaVersion.VERSION_17

internal val Project.libs: VersionCatalog
    get() = extensions.getByType<VersionCatalogsExtension>().named("libs")

internal fun VersionCatalog.lib(alias: String): Provider<MinimalExternalModuleDependency> =
    findLibrary(alias).orElseThrow { IllegalArgumentException("No library '$alias' in libs.versions.toml") }

internal fun ApplicationExtension.configureMeetlyAndroid() {
    compileSdk {
        version = release(MeetlySdk.COMPILE) { minorApiLevel = MeetlySdk.COMPILE_MINOR }
    }
    defaultConfig {
        minSdk = MeetlySdk.MIN
        targetSdk = MeetlySdk.TARGET
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    compileOptions {
        sourceCompatibility = JAVA_VERSION
        targetCompatibility = JAVA_VERSION
    }
    testOptions { unitTests.isIncludeAndroidResources = true }
    lint {
        abortOnError = true
        checkDependencies = true
        error += setOf("MissingTranslation", "ExtraTranslation")
    }
}

internal fun LibraryExtension.configureMeetlyAndroid() {
    compileSdk {
        version = release(MeetlySdk.COMPILE) { minorApiLevel = MeetlySdk.COMPILE_MINOR }
    }
    defaultConfig {
        minSdk = MeetlySdk.MIN
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    compileOptions {
        sourceCompatibility = JAVA_VERSION
        targetCompatibility = JAVA_VERSION
    }
    testOptions { unitTests.isIncludeAndroidResources = true }
    lint {
        abortOnError = true
        error += setOf("MissingTranslation", "ExtraTranslation")
    }
}
