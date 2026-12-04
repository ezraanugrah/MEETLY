package io.github.ezraanugrah.meetly.feature.onboarding

import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class OnboardingScreenTest {

    @get:Rule
    val compose = createComposeRule()

    @Test
    fun `next walks through the pages and get started finishes`() {
        var finished = 0
        compose.setContent { MeetlyTheme { OnboardingScreen(onFinished = { finished++ }) } }

        compose.onNodeWithText("Meetings made simple").assertExists()
        compose.onNodeWithText("Next").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("You decide who comes in").assertExists()
        compose.onNodeWithText("Next").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Light on your data").assertExists()
        assertEquals(0, finished)

        compose.onNodeWithText("Get Started").performClick()
        assertEquals(1, finished)
    }

    @Test
    fun `skip finishes right away`() {
        var finished = 0
        compose.setContent { MeetlyTheme { OnboardingScreen(onFinished = { finished++ }) } }
        compose.onNodeWithText("Skip").performClick()
        assertEquals(1, finished)
    }
}
