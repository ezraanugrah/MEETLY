package io.github.ezraanugrah.meetly.feature.auth

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButton
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButtonStyle
import io.github.ezraanugrah.meetly.core.designsystem.component.LanguageToggle
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyLogo
import io.github.ezraanugrah.meetly.core.designsystem.component.MockUiBanner
import io.github.ezraanugrah.meetly.core.designsystem.component.SocialButton
import io.github.ezraanugrah.meetly.core.designsystem.component.TextDivider
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import kotlinx.coroutines.launch
import io.github.ezraanugrah.meetly.core.designsystem.R as DesignR

/**
 * Login / register entry (reference screen 2).
 *
 * 🎭 Mock UI: no account system exists yet (Phase 2). Every action only shows a
 * "not available yet" message; nothing is sent anywhere.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LoginScreen(onBack: (() -> Unit)?, modifier: Modifier = Modifier) {
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val notAvailable = stringResource(DesignR.string.ds_preview_not_available)
    val showNotAvailable: () -> Unit = {
        scope.launch {
            snackbar.currentSnackbarData?.dismiss()
            snackbar.showSnackbar(notAvailable)
        }
    }

    Scaffold(
        modifier = modifier.fillMaxSize(),
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            TopAppBar(
                title = {},
                navigationIcon = {
                    if (onBack != null) {
                        IconButton(onClick = onBack) {
                            Icon(painterResource(MeetlyIcons.ArrowBack), contentDescription = stringResource(R.string.auth_back))
                        }
                    }
                },
                actions = { LanguageToggle(Modifier.padding(end = 12.dp)) },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = MeetlyTheme.spacing.screen, vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            MockUiBanner()
            Spacer(Modifier.height(12.dp))
            MeetlyLogo(size = 56.dp)
            Text(
                stringResource(R.string.auth_welcome_title),
                style = MaterialTheme.typography.headlineSmall,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                stringResource(R.string.auth_welcome_subtitle),
                style = MaterialTheme.typography.bodyMedium,
                color = MeetlyTheme.colors.textSecondary,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(12.dp))
            SocialButton(stringResource(R.string.auth_continue_google), logo = MeetlyIcons.GoogleLogo, onClick = showNotAvailable)
            SocialButton(
                stringResource(R.string.auth_continue_email),
                logo = MeetlyIcons.Mail,
                onClick = showNotAvailable,
                tintLogo = true,
            )
            TextDivider(stringResource(R.string.auth_or), Modifier.padding(vertical = 4.dp))
            MeetlyButton(
                stringResource(R.string.auth_create_account),
                onClick = showNotAvailable,
                modifier = Modifier.fillMaxWidth(),
            )
            MeetlyButton(
                stringResource(R.string.auth_join_as_guest),
                onClick = showNotAvailable,
                style = MeetlyButtonStyle.Text,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                stringResource(R.string.auth_legal),
                style = MaterialTheme.typography.bodySmall,
                color = MeetlyTheme.colors.textSecondary,
                textAlign = TextAlign.Center,
            )
        }
    }
}

@Preview
@Composable
private fun LoginPreview() {
    MeetlyTheme { LoginScreen(onBack = {}) }
}
