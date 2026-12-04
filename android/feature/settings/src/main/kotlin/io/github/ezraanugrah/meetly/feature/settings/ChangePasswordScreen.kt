package io.github.ezraanugrah.meetly.feature.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.input.TextFieldState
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.ezraanugrah.meetly.core.designsystem.component.EmptyState
import io.github.ezraanugrah.meetly.core.designsystem.component.LanguageToggle
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButton
import io.github.ezraanugrah.meetly.core.designsystem.component.PasswordField
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import io.github.ezraanugrah.meetly.core.ui.message
import io.github.ezraanugrah.meetly.core.ui.serverFieldMessage

@Composable
fun ChangePasswordRoute(
    onBack: () -> Unit,
    onDone: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: ChangePasswordViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    ChangePasswordScreen(
        state = state,
        current = viewModel.current,
        new = viewModel.new,
        confirm = viewModel.confirm,
        onBack = onBack,
        onSubmit = viewModel::submit,
        onErrorShown = viewModel::errorShown,
        onDone = onDone,
        modifier = modifier,
    )
}

/** Change password (FR-AUTH-06). Other devices are signed out by the server. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChangePasswordScreen(
    state: ChangePasswordUiState,
    current: TextFieldState,
    new: TextFieldState,
    confirm: TextFieldState,
    onBack: () -> Unit,
    onSubmit: () -> Unit,
    onErrorShown: () -> Unit,
    onDone: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val snackbar = remember { SnackbarHostState() }
    val errorText = state.error?.message()
    LaunchedEffect(errorText) {
        if (errorText != null) {
            snackbar.showSnackbar(errorText)
            onErrorShown()
        }
    }
    Scaffold(
        modifier = modifier.fillMaxSize(),
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.settings_change_password)) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(painterResource(MeetlyIcons.ArrowBack), contentDescription = stringResource(R.string.settings_back))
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
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = MeetlyTheme.spacing.screen, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (state.done) {
                EmptyState(
                    icon = MeetlyIcons.Check,
                    title = stringResource(R.string.settings_password_changed_title),
                    body = stringResource(R.string.settings_password_changed_body),
                    action = {
                        MeetlyButton(stringResource(R.string.settings_done), onClick = onDone, modifier = Modifier.fillMaxWidth())
                    },
                )
                return@Column
            }
            Text(
                stringResource(R.string.settings_change_password_body),
                style = MaterialTheme.typography.bodyMedium,
                color = MeetlyTheme.colors.textSecondary,
            )
            PasswordField(
                state = current,
                label = stringResource(R.string.settings_current_password),
                errorText = state.currentProblem?.message(),
                enabled = !state.loading,
                imeAction = ImeAction.Next,
            )
            PasswordField(
                state = new,
                label = stringResource(R.string.settings_new_password),
                helperText = stringResource(R.string.settings_new_password_helper),
                errorText = state.newProblem?.message() ?: state.newServerMessage?.let { serverFieldMessage(it) },
                enabled = !state.loading,
                imeAction = ImeAction.Next,
            )
            PasswordField(
                state = confirm,
                label = stringResource(R.string.settings_confirm_password),
                errorText = state.confirmProblem?.message(),
                enabled = !state.loading,
                imeAction = ImeAction.Done,
                onKeyboardAction = { onSubmit() },
            )
            Spacer(Modifier.height(8.dp))
            MeetlyButton(
                stringResource(R.string.settings_change_password_submit),
                onClick = onSubmit,
                loading = state.loading,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}
