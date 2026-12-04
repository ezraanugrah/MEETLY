package io.github.ezraanugrah.meetly.feature.settings

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import io.github.ezraanugrah.meetly.core.testing.sampleUser
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class ProfileScreenTest {
    @get:Rule val compose = createComposeRule()

    private fun show(state: ProfileUiState, onOpen: (ProfileDialog) -> Unit = {}, onSignOut: () -> Unit = {}) {
        compose.setContent {
            MeetlyTheme {
                ProfileScreen(
                    state = state,
                    appVersion = "0.2.0",
                    onBack = {},
                    onChangePassword = {},
                    onOpen = onOpen,
                    onDismissDialog = {},
                    onSaveName = {},
                    onSignOut = onSignOut,
                    onSignOutAll = {},
                    onDeleteAccount = {},
                    onNoticeShown = {},
                    onErrorShown = {},
                )
            }
        }
    }

    @Test
    fun `shows the account and its actions`() {
        val opened = mutableListOf<ProfileDialog>()
        var signedOut = false
        show(ProfileUiState(user = sampleUser), onOpen = { opened += it }, onSignOut = { signedOut = true })
        // Once in the header, once as the value of the Name row.
        compose.onAllNodesWithText("Rina Kartika").assertCountEquals(2)
        compose.onNodeWithText("rina@example.test").assertExists()
        compose.onNodeWithText("Change password").assertExists()
        compose.onNodeWithText("Meetly version 0.2.0").performScrollTo().assertExists()

        compose.onNodeWithText("Sign out of all devices").performScrollTo().performClick()
        compose.onNodeWithText("Delete Account").performScrollTo().performClick()
        compose.onNodeWithText("Sign Out").performScrollTo().performClick()
        assertEquals(listOf(ProfileDialog.SignOutAll, ProfileDialog.DeleteAccount), opened)
        assertEquals(true, signedOut)
    }

    @Test
    fun `a Google-only account has no password to change`() {
        show(ProfileUiState(user = sampleUser.copy(hasPassword = false, providers = listOf("google"))))
        compose.onNodeWithText("Change password").assertDoesNotExist()
    }

    @Test
    fun `deleting asks for the password`() {
        show(ProfileUiState(user = sampleUser, dialog = ProfileDialog.DeleteAccount))
        compose.onNodeWithText("Delete your account?").assertExists()
        compose.onNodeWithText("Enter your password to confirm").assertExists()
    }
}
