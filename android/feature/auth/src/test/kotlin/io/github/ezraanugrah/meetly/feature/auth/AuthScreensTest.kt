package io.github.ezraanugrah.meetly.feature.auth

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import io.github.ezraanugrah.meetly.core.model.AppError
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class AuthScreensTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun `welcome opens sign-in and registration and is honest about Google`() {
        var opened = ""
        compose.setContent {
            MeetlyTheme { WelcomeScreen(onSignIn = { opened += "signIn," }, onRegister = { opened += "register," }) }
        }
        compose.onNodeWithText("Mock UI").assertDoesNotExist()
        compose.onNodeWithText("Continue with Email").performScrollTo().performClick()
        compose.onNodeWithText("Create New Account").performScrollTo().performClick()
        assertEquals("signIn,register,", opened)

        compose.onNodeWithText("Continue with Google").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Google sign-in is coming soon. Use your email for now.").assertExists()
    }

    @Test
    fun `sign-in shows a translated form error`() {
        compose.setContent {
            MeetlyTheme {
                SignInScreen(
                    state = SignInUiState(error = AppError.InvalidCredentials),
                    email = TextFieldState(),
                    password = TextFieldState(),
                    onBack = {},
                    onSubmit = {},
                    onRegister = {},
                )
            }
        }
        compose.onNodeWithText("The email or password is incorrect.").assertExists()
    }

    @Test
    @Config(sdk = [35], qualifiers = "in")
    fun `register explains a common password in Indonesian`() {
        compose.setContent {
            MeetlyTheme {
                RegisterScreen(
                    state = RegisterUiState(serverFieldMessages = mapOf("password" to "is too common")),
                    name = TextFieldState(),
                    email = TextFieldState(),
                    password = TextFieldState(),
                    confirm = TextFieldState(),
                    onBack = {},
                    onSubmit = {},
                    onSignIn = {},
                )
            }
        }
        compose.onNodeWithText("Kata sandi ini terlalu umum. Pilih yang lain.").performScrollTo().assertExists()
    }
}
