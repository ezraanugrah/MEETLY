package io.github.ezraanugrah.meetly

import android.graphics.Bitmap
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.ezraanugrah.meetly.core.designsystem.catalog.DesignCatalogScreen
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import io.github.ezraanugrah.meetly.core.domain.FieldProblem
import io.github.ezraanugrah.meetly.core.model.User
import io.github.ezraanugrah.meetly.feature.auth.RegisterScreen
import io.github.ezraanugrah.meetly.feature.auth.RegisterUiState
import io.github.ezraanugrah.meetly.feature.auth.SignInScreen
import io.github.ezraanugrah.meetly.feature.auth.SignInUiState
import io.github.ezraanugrah.meetly.feature.auth.WelcomeScreen
import io.github.ezraanugrah.meetly.feature.home.HomeScreen
import io.github.ezraanugrah.meetly.feature.home.previewHomeState
import io.github.ezraanugrah.meetly.feature.onboarding.OnboardingScreen
import io.github.ezraanugrah.meetly.feature.settings.ProfileScreen
import io.github.ezraanugrah.meetly.feature.settings.ProfileUiState
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/**
 * Renders the screens to PNG files in `app/build/screenshots/` for visual review
 * (light/dark, English/Indonesian). These are images for people to look at, not pixel
 * comparisons; they run on the JVM, so no emulator is needed.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ScreenshotCaptureTest {

    @get:Rule
    val compose = createComposeRule()

    private val user = User("u1", "rina@example.test", "Rina Kartika", null, hasPassword = true, providers = emptyList())

    private fun capture(name: String, dark: Boolean, content: @Composable () -> Unit) {
        compose.setContent { MeetlyTheme(darkTheme = dark) { content() } }
        compose.waitForIdle()
        val bitmap = compose.onRoot().captureToImage().asAndroidBitmap()
        val folder = File("build/screenshots").apply { mkdirs() }
        File(folder, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Composable
    private fun SignIn(state: SignInUiState = SignInUiState()) = SignInScreen(
        state = state,
        email = TextFieldState("rina@example.test"),
        password = TextFieldState("kopi susu"),
        onBack = {},
        onSubmit = {},
        onRegister = {},
    )

    @Composable
    private fun Register(state: RegisterUiState = RegisterUiState()) = RegisterScreen(
        state = state,
        name = TextFieldState("Rina Kartika"),
        email = TextFieldState("rina@example"),
        password = TextFieldState("kopi"),
        confirm = TextFieldState(),
        onBack = {},
        onSubmit = {},
        onSignIn = {},
    )

    @Composable
    private fun Profile() = ProfileScreen(
        state = ProfileUiState(user = user),
        appVersion = "0.2.0",
        onBack = {},
        onChangePassword = {},
        onOpen = {},
        onDismissDialog = {},
        onSaveName = {},
        onSignOut = {},
        onSignOutAll = {},
        onDeleteAccount = {},
        onNoticeShown = {},
        onErrorShown = {},
        onOpenDesignCatalog = {},
    )

    private val invalidRegistration = RegisterUiState(
        emailProblem = FieldProblem.InvalidEmail,
        passwordProblem = FieldProblem.PasswordTooShort,
        confirmProblem = FieldProblem.PasswordsDiffer,
    )

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
    fun onboardingLight() = capture("onboarding-en-light", dark = false) { OnboardingScreen(onFinished = {}) }

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
    fun welcomeLight() = capture("welcome-en-light", dark = false) { WelcomeScreen(onSignIn = {}, onRegister = {}) }

    @Test
    @Config(sdk = [35], qualifiers = "in-w411dp-h891dp-xxhdpi")
    fun welcomeIndonesianDark() = capture("welcome-id-dark", dark = true) { WelcomeScreen(onSignIn = {}, onRegister = {}) }

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
    fun signInLight() = capture("sign-in-en-light", dark = false) { SignIn() }

    @Test
    @Config(sdk = [35], qualifiers = "in-w411dp-h891dp-xxhdpi")
    fun signInErrorIndonesianDark() = capture("sign-in-error-id-dark", dark = true) {
        SignIn(SignInUiState(error = io.github.ezraanugrah.meetly.core.model.AppError.InvalidCredentials))
    }

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
    fun registerErrorsLight() = capture("register-errors-en-light", dark = false) { Register(invalidRegistration) }

    @Test
    @Config(sdk = [35], qualifiers = "in-w411dp-h891dp-xxhdpi")
    fun registerIndonesianDark() = capture("register-id-dark", dark = true) { Register() }

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
    fun homeLight() = capture("home-en-light", dark = false) { HomeScreen(previewHomeState(), onOpenProfile = {}, onNewMeeting = {}, onJoinMeeting = {}) }

    @Test
    @Config(sdk = [35], qualifiers = "in-w411dp-h891dp-xxhdpi")
    fun homeIndonesianDark() = capture("home-id-dark", dark = true) { HomeScreen(previewHomeState(), onOpenProfile = {}, onNewMeeting = {}, onJoinMeeting = {}) }

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
    fun profileLight() = capture("profile-en-light", dark = false) { Profile() }

    @Test
    @Config(sdk = [35], qualifiers = "in-w411dp-h891dp-xxhdpi")
    fun profileIndonesianDark() = capture("profile-id-dark", dark = true) { Profile() }

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
    fun catalogLight() = capture("catalog-en-light", dark = false) { DesignCatalogScreen(onBack = {}) }

    @Test
    @Config(sdk = [35], qualifiers = "in-w411dp-h891dp-xxhdpi")
    fun catalogIndonesianDark() = capture("catalog-id-dark", dark = true) { DesignCatalogScreen(onBack = {}) }
}
