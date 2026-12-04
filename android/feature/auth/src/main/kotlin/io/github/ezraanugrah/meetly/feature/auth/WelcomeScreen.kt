package io.github.ezraanugrah.meetly.feature.auth

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButton
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButtonStyle
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyLogo
import io.github.ezraanugrah.meetly.core.designsystem.component.SocialButton
import io.github.ezraanugrah.meetly.core.designsystem.component.TextDivider
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import kotlinx.coroutines.launch

/**
 * Sign-in entry (reference screen 2). Email sign-in and registration work; Google sign-in
 * waits for the owner's OAuth client (task 2.4) and guest entry needs meetings (Phase 3), so
 * those two buttons say so honestly instead of pretending.
 */
@Composable
fun WelcomeScreen(
    onSignIn: () -> Unit,
    onRegister: () -> Unit,
    modifier: Modifier = Modifier,
    onBack: (() -> Unit)? = null,
) {
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val googleLater = stringResource(R.string.auth_google_coming_soon)
    val guestLater = stringResource(R.string.auth_guest_coming_soon)
    val tell: (String) -> Unit = { message ->
        scope.launch {
            snackbar.currentSnackbarData?.dismiss()
            snackbar.showSnackbar(message)
        }
    }

    AuthScaffold(onBack = onBack, snackbar = snackbar, modifier = modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Spacer(Modifier.height(12.dp))
        MeetlyLogo(size = 56.dp)
        Text(
            stringResource(R.string.auth_welcome_title),
            style = MaterialTheme.typography.headlineSmall,
            textAlign = TextAlign.Center,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            stringResource(R.string.auth_welcome_subtitle),
            style = MaterialTheme.typography.bodyMedium,
            color = MeetlyTheme.colors.textSecondary,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(12.dp))
        SocialButton(stringResource(R.string.auth_continue_google), logo = MeetlyIcons.GoogleLogo, onClick = { tell(googleLater) })
        SocialButton(stringResource(R.string.auth_continue_email), logo = MeetlyIcons.Mail, onClick = onSignIn, tintLogo = true)
        TextDivider(stringResource(R.string.auth_or), Modifier.padding(vertical = 4.dp))
        MeetlyButton(stringResource(R.string.auth_create_account), onClick = onRegister, modifier = Modifier.fillMaxWidth())
        MeetlyButton(stringResource(R.string.auth_join_as_guest), onClick = { tell(guestLater) }, style = MeetlyButtonStyle.Text)
        Spacer(Modifier.height(8.dp))
        Text(
            stringResource(R.string.auth_legal),
            style = MaterialTheme.typography.bodySmall,
            color = MeetlyTheme.colors.textSecondary,
            textAlign = TextAlign.Center,
        )
    }
}

@Preview
@Composable
private fun WelcomePreview() {
    MeetlyTheme { WelcomeScreen(onSignIn = {}, onRegister = {}) }
}
