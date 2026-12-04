package io.github.ezraanugrah.meetly.core.designsystem.component

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.util.Locale

/** Compose UI tests on the JVM (Robolectric), so they run in CI without an emulator. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class ComponentBehaviourTest {

    @get:Rule
    val compose = createComposeRule()

    @Test
    fun `language toggle names the current language and switches to the other`() {
        var picked: AppLanguage? = null
        compose.setContent {
            MeetlyTheme { LanguageToggle(current = AppLanguage.English, onClick = { picked = AppLanguage.English.other }) }
        }
        compose.onNodeWithContentDescription("Language: English. Switch to Indonesian.").performClick()
        assertEquals(AppLanguage.Indonesian, picked)
    }

    @Test
    fun `app language maps both Indonesian codes`() {
        assertEquals(AppLanguage.Indonesian, AppLanguage.of(Locale.forLanguageTag("in")))
        assertEquals(AppLanguage.Indonesian, AppLanguage.of(Locale.forLanguageTag("id-ID")))
        assertEquals(AppLanguage.English, AppLanguage.of(Locale.forLanguageTag("en-US")))
        assertEquals(AppLanguage.English, AppLanguage.of(Locale.forLanguageTag("fr")))
        assertEquals(AppLanguage.English, AppLanguage.of(null))
    }

    @Test
    fun `button calls onClick`() {
        var clicks = 0
        compose.setContent { MeetlyTheme { MeetlyButton("Join", onClick = { clicks++ }) } }
        compose.onNodeWithText("Join").performClick()
        assertEquals(1, clicks)
    }

    @Test
    fun `loading button ignores taps and announces loading`() {
        var clicks = 0
        compose.setContent { MeetlyTheme { MeetlyButton("Join", onClick = { clicks++ }, loading = true) } }
        compose.onNodeWithText("Join").assertIsNotEnabled().performClick()
        compose.onNodeWithContentDescription("Loading", useUnmergedTree = true).assertExists()
        assertEquals(0, clicks)
    }

    @Test
    fun `send stays disabled until there is text`() {
        var sent = 0
        val state = TextFieldState()
        compose.setContent { MeetlyTheme { MessageInput(state = state, onSend = { sent++ }) } }
        compose.onNodeWithContentDescription("Send").assertIsNotEnabled()
        compose.onNode(hasSetTextAction()).performTextInput("Hello")
        compose.onNodeWithContentDescription("Send").assertIsEnabled().performClick()
        assertEquals(1, sent)
    }

    @Test
    fun `meeting ID field keeps only the ID digits`() {
        val state = TextFieldState()
        compose.setContent { MeetlyTheme { MeetingIdField(state = state) } }
        compose.onNode(hasSetTextAction()).performTextInput("https://meetly.example/j/1234567890")
        compose.waitForIdle()
        assertEquals("1234567890", state.text.toString())
    }

    @Test
    fun `coming soon control cannot be tapped`() {
        var clicks = 0
        compose.setContent {
            MeetlyTheme { ControlButton(icon = io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons.ScreenShare, label = "Share", onClick = { clicks++ }, comingSoon = true) }
        }
        compose.onNodeWithContentDescription("Share, Coming soon").assertIsNotEnabled().performClick()
        assertEquals(0, clicks)
    }
}
