package io.github.ezraanugrah.meetly

import android.graphics.Bitmap
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.ezraanugrah.meetly.core.designsystem.catalog.DesignCatalogScreen
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import io.github.ezraanugrah.meetly.feature.auth.LoginScreen
import io.github.ezraanugrah.meetly.feature.home.HomeScreen
import io.github.ezraanugrah.meetly.feature.home.sampleHomeStateForPreview
import io.github.ezraanugrah.meetly.feature.onboarding.OnboardingScreen
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/**
 * Renders the Phase 1 screens to PNG files in `app/build/screenshots/` for visual review
 * (light/dark, English/Indonesian). These are images for people to look at, not pixel
 * comparisons; they run on the JVM, so no emulator is needed.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ScreenshotCaptureTest {

    @get:Rule
    val compose = createComposeRule()

    private fun capture(name: String, dark: Boolean, content: @Composable () -> Unit) {
        compose.setContent { MeetlyTheme(darkTheme = dark) { content() } }
        compose.waitForIdle()
        val bitmap = compose.onRoot().captureToImage().asAndroidBitmap()
        val folder = File("build/screenshots").apply { mkdirs() }
        File(folder, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
    fun onboardingLight() = capture("onboarding-en-light", dark = false) { OnboardingScreen(onFinished = {}) }

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
    fun loginLight() = capture("login-en-light", dark = false) { LoginScreen(onBack = {}) }

    @Test
    @Config(sdk = [35], qualifiers = "in-w411dp-h891dp-xxhdpi")
    fun loginIndonesianDark() = capture("login-id-dark", dark = true) { LoginScreen(onBack = {}) }

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
    fun homeLight() = capture("home-en-light", dark = false) { HomeScreen(sampleHomeStateForPreview()) }

    @Test
    @Config(sdk = [35], qualifiers = "in-w411dp-h891dp-xxhdpi")
    fun homeIndonesianDark() = capture("home-id-dark", dark = true) { HomeScreen(sampleHomeStateForPreview()) }

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
    fun catalogLight() = capture("catalog-en-light", dark = false) { DesignCatalogScreen(onBack = {}) }

    @Test
    @Config(sdk = [35], qualifiers = "in-w411dp-h891dp-xxhdpi")
    fun catalogIndonesianDark() = capture("catalog-id-dark", dark = true) { DesignCatalogScreen(onBack = {}) }
}
