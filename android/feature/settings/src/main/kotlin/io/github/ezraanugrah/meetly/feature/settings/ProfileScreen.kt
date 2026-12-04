package io.github.ezraanugrah.meetly.feature.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.ezraanugrah.meetly.core.designsystem.component.Avatar
import io.github.ezraanugrah.meetly.core.designsystem.component.ConfirmDialog
import io.github.ezraanugrah.meetly.core.designsystem.component.LanguageToggle
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButton
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButtonStyle
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyTextField
import io.github.ezraanugrah.meetly.core.designsystem.component.PasswordField
import io.github.ezraanugrah.meetly.core.designsystem.component.SettingsRow
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import io.github.ezraanugrah.meetly.core.model.User
import io.github.ezraanugrah.meetly.core.ui.message

@Composable
fun ProfileRoute(
    onBack: () -> Unit,
    onChangePassword: () -> Unit,
    appVersion: String,
    modifier: Modifier = Modifier,
    onOpenDesignCatalog: (() -> Unit)? = null,
    viewModel: ProfileViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    ProfileScreen(
        state = state,
        appVersion = appVersion,
        onBack = onBack,
        onChangePassword = onChangePassword,
        onOpen = viewModel::open,
        onDismissDialog = viewModel::dismissDialog,
        onSaveName = viewModel::saveName,
        onSignOut = viewModel::signOut,
        onSignOutAll = viewModel::signOutAllDevices,
        onDeleteAccount = viewModel::deleteAccount,
        onNoticeShown = viewModel::noticeShown,
        onErrorShown = viewModel::errorShown,
        onOpenDesignCatalog = onOpenDesignCatalog,
        modifier = modifier,
    )
}

/** Profile and account settings (reference: Profile tab). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(
    state: ProfileUiState,
    appVersion: String,
    onBack: () -> Unit,
    onChangePassword: () -> Unit,
    onOpen: (ProfileDialog) -> Unit,
    onDismissDialog: () -> Unit,
    onSaveName: (String) -> Unit,
    onSignOut: () -> Unit,
    onSignOutAll: () -> Unit,
    onDeleteAccount: (String?) -> Unit,
    onNoticeShown: () -> Unit,
    onErrorShown: () -> Unit,
    modifier: Modifier = Modifier,
    onOpenDesignCatalog: (() -> Unit)? = null,
) {
    val snackbar = remember { SnackbarHostState() }
    val nameUpdated = stringResource(R.string.settings_name_updated)
    val errorText = state.error?.message()
    LaunchedEffect(state.notice) {
        if (state.notice == ProfileNotice.NameUpdated) {
            snackbar.showSnackbar(nameUpdated)
            onNoticeShown()
        }
    }
    // Errors without an open dialog (e.g. sign out of all devices offline) go to the snackbar.
    LaunchedEffect(errorText, state.dialog) {
        if (errorText != null && state.dialog == null) {
            snackbar.showSnackbar(errorText)
            onErrorShown()
        }
    }

    Scaffold(
        modifier = modifier.fillMaxSize(),
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.settings_title)) },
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
                .verticalScroll(rememberScrollState())
                .padding(horizontal = MeetlyTheme.spacing.screen, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            state.user?.let { ProfileHeader(it) }
            Spacer(Modifier.height(16.dp))
            SectionTitle(stringResource(R.string.settings_section_account))
            SettingsRow(
                title = stringResource(R.string.settings_display_name),
                icon = MeetlyIcons.Person,
                value = state.user?.displayName,
                onClick = { onOpen(ProfileDialog.EditName) },
            )
            if (state.user?.hasPassword != false) {
                SettingsRow(
                    title = stringResource(R.string.settings_change_password),
                    icon = MeetlyIcons.Lock,
                    onClick = onChangePassword,
                )
            }
            SettingsRow(
                title = stringResource(R.string.settings_sign_out_all),
                icon = MeetlyIcons.Shield,
                onClick = { onOpen(ProfileDialog.SignOutAll) },
            )
            Spacer(Modifier.height(16.dp))
            if (onOpenDesignCatalog != null) {
                SectionTitle(stringResource(R.string.settings_section_developer))
                SettingsRow(
                    title = stringResource(R.string.settings_design_catalog),
                    icon = MeetlyIcons.Palette,
                    onClick = onOpenDesignCatalog,
                )
                Spacer(Modifier.height(16.dp))
            }
            MeetlyButton(
                stringResource(R.string.settings_sign_out),
                onClick = onSignOut,
                style = MeetlyButtonStyle.Secondary,
                leadingIcon = MeetlyIcons.Logout,
                loading = state.busy && state.dialog == null,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(8.dp))
            MeetlyButton(
                stringResource(R.string.settings_delete_account),
                onClick = { onOpen(ProfileDialog.DeleteAccount) },
                style = MeetlyButtonStyle.Danger,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(12.dp))
            Text(
                stringResource(R.string.settings_version, appVersion),
                style = MaterialTheme.typography.bodySmall,
                color = MeetlyTheme.colors.textSecondary,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }

    when (state.dialog) {
        ProfileDialog.EditName -> EditNameDialog(state, onSaveName, onDismissDialog)
        ProfileDialog.SignOutAll -> ConfirmDialog(
            title = stringResource(R.string.settings_sign_out_all_title),
            body = errorText ?: stringResource(R.string.settings_sign_out_all_body),
            confirmLabel = stringResource(R.string.settings_sign_out_all_confirm),
            dismissLabel = stringResource(R.string.settings_cancel),
            onConfirm = onSignOutAll,
            onDismiss = onDismissDialog,
            destructive = true,
        )
        ProfileDialog.DeleteAccount -> DeleteAccountDialog(state, onDeleteAccount, onDismissDialog)
        null -> Unit
    }
}

@Composable
private fun ProfileHeader(user: User) {
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Avatar(name = user.displayName, size = 72.dp)
        Spacer(Modifier.height(12.dp))
        Text(user.displayName, style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
        Text(user.email, style = MaterialTheme.typography.bodyMedium, color = MeetlyTheme.colors.textSecondary)
    }
}

@Composable
private fun SectionTitle(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.labelLarge,
        color = MeetlyTheme.colors.textSecondary,
        modifier = Modifier
            .padding(vertical = 8.dp)
            .semantics { heading() },
    )
}

@Composable
private fun EditNameDialog(state: ProfileUiState, onSave: (String) -> Unit, onDismiss: () -> Unit) {
    val name = rememberTextFieldState()
    LaunchedEffect(Unit) { name.setTextAndPlaceCursorAtEnd(state.user?.displayName.orEmpty()) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.settings_edit_name_title)) },
        text = {
            MeetlyTextField(
                state = name,
                label = stringResource(R.string.settings_display_name),
                errorText = state.nameProblem?.message() ?: state.error?.message(),
                enabled = !state.busy,
            )
        },
        confirmButton = {
            TextButton(onClick = { onSave(name.text.toString()) }, enabled = !state.busy) {
                Text(stringResource(R.string.settings_save))
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !state.busy) { Text(stringResource(R.string.settings_cancel)) }
        },
        shape = MaterialTheme.shapes.large,
        containerColor = MaterialTheme.colorScheme.surface,
    )
}

@Composable
private fun DeleteAccountDialog(state: ProfileUiState, onDelete: (String?) -> Unit, onDismiss: () -> Unit) {
    val password = rememberTextFieldState()
    val needsPassword = state.user?.hasPassword != false
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.settings_delete_title)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(R.string.settings_delete_body), style = MaterialTheme.typography.bodyMedium)
                if (needsPassword) {
                    PasswordField(
                        state = password,
                        label = stringResource(R.string.settings_delete_password),
                        errorText = state.error?.message(),
                        enabled = !state.busy,
                    )
                } else {
                    Text(
                        state.error?.message() ?: stringResource(R.string.settings_delete_google_note),
                        style = MaterialTheme.typography.bodySmall,
                        color = if (state.error != null) MeetlyTheme.colors.danger else MeetlyTheme.colors.textSecondary,
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { onDelete(if (needsPassword) password.text.toString() else null) },
                enabled = !state.busy && (!needsPassword || password.text.isNotEmpty()),
            ) {
                Text(stringResource(R.string.settings_delete_confirm), color = MeetlyTheme.colors.danger)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !state.busy) { Text(stringResource(R.string.settings_cancel)) }
        },
        shape = MaterialTheme.shapes.large,
        containerColor = MaterialTheme.colorScheme.surface,
    )
}
