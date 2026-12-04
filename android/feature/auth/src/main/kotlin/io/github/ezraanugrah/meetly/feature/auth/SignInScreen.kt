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
import io.github.ezraanugrah.meetly.core.ui.message

@Composable
fun SignInRoute(
    onBack: () -> Unit,
    onRegister: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: SignInViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    SignInScreen(
        state = state,
        email = viewModel.email,
        password = viewModel.password,
        onBack = onBack,
        onSubmit = viewModel::submit,
        onRegister = onRegister,
        modifier = modifier,
    )
}

/** Sign in with email and password (FR-AUTH-02). */
@Composable
fun SignInScreen(
    state: SignInUiState,
    email: TextFieldState,
    password: TextFieldState,
    onBack: () -> Unit,
    onSubmit: () -> Unit,
    onRegister: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val snackbar = remember { SnackbarHostState() }
    AuthScaffold(onBack = onBack, snackbar = snackbar, modifier = modifier) {
        Text(
            stringResource(R.string.auth_sign_in_title),
            style = MaterialTheme.typography.headlineSmall,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            stringResource(R.string.auth_sign_in_subtitle),
            style = MaterialTheme.typography.bodyMedium,
            color = MeetlyTheme.colors.textSecondary,
        )
        Spacer(Modifier.height(4.dp))
        state.error?.let { FormError(it.message()) }
        MeetlyTextField(
            state = email,
            label = stringResource(R.string.auth_email),
            placeholder = stringResource(R.string.auth_email_placeholder),
            leadingIcon = MeetlyIcons.Mail,
            errorText = state.emailProblem?.message(),
            enabled = !state.loading,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
        )
        PasswordField(
            state = password,
            label = stringResource(R.string.auth_password),
            errorText = state.passwordProblem?.message(),
            enabled = !state.loading,
            imeAction = ImeAction.Done,
            onKeyboardAction = { onSubmit() },
        )
        Spacer(Modifier.height(4.dp))
        MeetlyButton(
            stringResource(R.string.auth_sign_in),
            onClick = onSubmit,
            loading = state.loading,
            modifier = Modifier.fillMaxWidth(),
        )
        MeetlyButton(
            stringResource(R.string.auth_no_account),
            onClick = onRegister,
            style = MeetlyButtonStyle.Text,
            enabled = !state.loading,
            modifier = Modifier.align(Alignment.CenterHorizontally),
        )
    }
}
