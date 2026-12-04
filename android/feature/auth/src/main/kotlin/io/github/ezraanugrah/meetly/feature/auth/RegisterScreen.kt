package io.github.ezraanugrah.meetly.feature.auth

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.ezraanugrah.meetly.core.designsystem.component.FormError
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButton
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButtonStyle
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyTextField
import io.github.ezraanugrah.meetly.core.designsystem.component.PasswordField
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import io.github.ezraanugrah.meetly.core.model.AppError
import io.github.ezraanugrah.meetly.core.ui.message
import io.github.ezraanugrah.meetly.core.ui.serverFieldMessage

@Composable
fun RegisterRoute(
    onBack: () -> Unit,
    onSignIn: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: RegisterViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    RegisterScreen(
        state = state,
        name = viewModel.name,
        email = viewModel.email,
        password = viewModel.password,
        confirm = viewModel.confirm,
        onBack = onBack,
        onSubmit = viewModel::submit,
        onSignIn = onSignIn,
        modifier = modifier,
    )
}

/** Create an account (FR-AUTH-01). */
@Composable
fun RegisterScreen(
    state: RegisterUiState,
    name: TextFieldState,
    email: TextFieldState,
    password: TextFieldState,
    confirm: TextFieldState,
    onBack: () -> Unit,
    onSubmit: () -> Unit,
    onSignIn: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val snackbar = remember { SnackbarHostState() }
    val server = state.serverFieldMessages
    AuthScaffold(onBack = onBack, snackbar = snackbar, modifier = modifier) {
        Text(
            stringResource(R.string.auth_register_title),
            style = MaterialTheme.typography.headlineSmall,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            stringResource(R.string.auth_register_subtitle),
            style = MaterialTheme.typography.bodyMedium,
            color = MeetlyTheme.colors.textSecondary,
        )
        Spacer(Modifier.height(4.dp))
        state.error?.let { error ->
            FormError(error.message())
            if (error == AppError.EmailTaken) {
                MeetlyButton(
                    stringResource(R.string.auth_sign_in_instead),
                    onClick = onSignIn,
                    style = MeetlyButtonStyle.Text,
                )
            }
        }
        MeetlyTextField(
            state = name,
            label = stringResource(R.string.auth_name),
            placeholder = stringResource(R.string.auth_name_placeholder),
            leadingIcon = MeetlyIcons.Person,
            errorText = state.nameProblem?.message() ?: server["displayName"]?.let { serverFieldMessage(it) },
            enabled = !state.loading,
            keyboardOptions = KeyboardOptions(
                capitalization = KeyboardCapitalization.Words,
                imeAction = ImeAction.Next,
            ),
        )
        MeetlyTextField(
            state = email,
            label = stringResource(R.string.auth_email),
            placeholder = stringResource(R.string.auth_email_placeholder),
            leadingIcon = MeetlyIcons.Mail,
            errorText = state.emailProblem?.message() ?: server["email"]?.let { serverFieldMessage(it) },
            enabled = !state.loading,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
        )
        PasswordField(
            state = password,
            label = stringResource(R.string.auth_password),
            helperText = stringResource(R.string.auth_password_helper),
            errorText = state.passwordProblem?.message() ?: server["password"]?.let { serverFieldMessage(it) },
            enabled = !state.loading,
            imeAction = ImeAction.Next,
        )
        PasswordField(
            state = confirm,
            label = stringResource(R.string.auth_confirm_password),
            errorText = state.confirmProblem?.message(),
            enabled = !state.loading,
            imeAction = ImeAction.Done,
            onKeyboardAction = { onSubmit() },
        )
        Spacer(Modifier.height(4.dp))
        MeetlyButton(
            stringResource(R.string.auth_create_account),
            onClick = onSubmit,
            loading = state.loading,
            modifier = Modifier.fillMaxWidth(),
        )
        MeetlyButton(
            stringResource(R.string.auth_have_account),
            onClick = onSignIn,
            style = MeetlyButtonStyle.Text,
            enabled = !state.loading,
            modifier = Modifier.align(Alignment.CenterHorizontally),
        )
    }
}
