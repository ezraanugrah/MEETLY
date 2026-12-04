package io.github.ezraanugrah.meetly.feature.auth

import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/** The login screen is mock UI: it must say so and must not pretend to sign in. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class LoginScreenTest {

    @get:Rule
    val compose = createComposeRule()

    @Test
    fun `shows the mock UI label`() {
        compose.setContent { MeetlyTheme { LoginScreen(onBack = null) } }
        compose.onNodeWithText("Mock UI").assertExists()
    }

    @Test
    fun `sign-in buttons only say that sign-in is not available yet`() {
        compose.setContent { MeetlyTheme { LoginScreen(onBack = null) } }
        compose.onNodeWithText("Continue with Google").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Not available yet. This screen is a preview.").assertExists()
    }
}
