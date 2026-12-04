package io.github.ezraanugrah.meetly.core.designsystem.component

import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.KeyboardActionHandler
import androidx.compose.foundation.text.input.OutputTransformation
import androidx.compose.foundation.text.input.TextFieldBuffer
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.TextObfuscationMode
import androidx.compose.foundation.text.input.insert
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextFieldColors
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.ezraanugrah.meetly.core.designsystem.R
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import io.github.ezraanugrah.meetly.core.model.MeetingCode

@Composable
private fun meetlyFieldColors(): TextFieldColors = OutlinedTextFieldDefaults.colors(
    unfocusedBorderColor = MaterialTheme.colorScheme.outline,
    focusedBorderColor = MaterialTheme.colorScheme.primary,
    unfocusedSupportingTextColor = MeetlyTheme.colors.textSecondary,
    focusedSupportingTextColor = MeetlyTheme.colors.textSecondary,
)

/** Label above the field, as in the reference. */
@Composable
private fun FieldLabel(label: String) {
    Text(text = label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface)
    Spacer(Modifier.height(6.dp))
}

/**
 * Text field with its label above it. Shows [errorText] instead of [helperText] when set.
 * The text lives in a [TextFieldState] owned by the caller (`rememberTextFieldState()` or a ViewModel).
 */
@Composable
fun MeetlyTextField(
    state: TextFieldState,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    helperText: String? = null,
    errorText: String? = null,
    enabled: Boolean = true,
    lineLimits: TextFieldLineLimits = TextFieldLineLimits.SingleLine,
    @DrawableRes leadingIcon: Int? = null,
    trailingContent: (@Composable () -> Unit)? = null,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    onKeyboardAction: KeyboardActionHandler? = null,
    inputTransformation: InputTransformation? = null,
    outputTransformation: OutputTransformation? = null,
) {
    Column(modifier) {
        FieldLabel(label)
        OutlinedTextField(
            state = state,
            modifier = Modifier
                .fillMaxWidth()
                .semantics { contentDescription = label },
            enabled = enabled,
            textStyle = MaterialTheme.typography.bodyLarge,
            placeholder = placeholder?.let { { Text(it, color = MeetlyTheme.colors.textDisabled) } },
            leadingIcon = leadingIcon?.let { { Icon(painterResource(it), contentDescription = null) } },
            trailingIcon = trailingContent,
            supportingText = (errorText ?: helperText)?.let { { Text(it) } },
            isError = errorText != null,
            inputTransformation = inputTransformation,
            outputTransformation = outputTransformation,
            keyboardOptions = keyboardOptions,
            onKeyboardAction = onKeyboardAction,
            lineLimits = lineLimits,
            shape = MaterialTheme.shapes.small,
            colors = meetlyFieldColors(),
        )
    }
}

/** Password field with a show/hide toggle. The password is never kept in saved instance state. */
@Composable
fun PasswordField(
    state: TextFieldState,
    label: String,
    modifier: Modifier = Modifier,
    helperText: String? = null,
    errorText: String? = null,
    enabled: Boolean = true,
    imeAction: ImeAction = ImeAction.Done,
    onKeyboardAction: KeyboardActionHandler? = null,
) {
    var visible by rememberSaveable { mutableStateOf(false) }
    Column(modifier) {
        FieldLabel(label)
        OutlinedSecureTextField(
            state = state,
            modifier = Modifier
                .fillMaxWidth()
                .semantics { contentDescription = label },
            enabled = enabled,
            textStyle = MaterialTheme.typography.bodyLarge,
            leadingIcon = { Icon(painterResource(MeetlyIcons.Lock), contentDescription = null) },
            trailingIcon = {
                IconButton(onClick = { visible = !visible }) {
                    Icon(
                        painter = painterResource(if (visible) MeetlyIcons.VisibilityOff else MeetlyIcons.Visibility),
                        contentDescription = stringResource(if (visible) R.string.ds_hide_password else R.string.ds_show_password),
                    )
                }
            },
            supportingText = (errorText ?: helperText)?.let { { Text(it) } },
            isError = errorText != null,
            textObfuscationMode = if (visible) TextObfuscationMode.Visible else TextObfuscationMode.RevealLastTyped,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = imeAction),
            onKeyboardAction = onKeyboardAction,
            shape = MaterialTheme.shapes.small,
            colors = meetlyFieldColors(),
        )
    }
}

/**
 * Meeting ID input. The state holds only digits (at most 10) and they are shown as `123 456 7890`.
 * A pasted link or text that ends in a meeting ID is reduced to that ID.
 */
@Composable
fun MeetingIdField(
    state: TextFieldState,
    modifier: Modifier = Modifier,
    label: String = stringResource(R.string.ds_meeting_id_label),
    showError: Boolean = false,
    enabled: Boolean = true,
    imeAction: ImeAction = ImeAction.Next,
    onKeyboardAction: KeyboardActionHandler? = null,
) {
    MeetlyTextField(
        state = state,
        label = label,
        modifier = modifier,
        placeholder = stringResource(R.string.ds_meeting_id_placeholder),
        errorText = if (showError) stringResource(R.string.ds_meeting_id_error) else null,
        enabled = enabled,
        leadingIcon = MeetlyIcons.Videocam,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = imeAction),
        onKeyboardAction = onKeyboardAction,
        inputTransformation = MeetingIdInputTransformation,
        outputTransformation = MeetingIdOutputTransformation,
    )
}

/** Digits to keep from what the user typed or pasted (at most 10). */
fun meetingIdDigits(raw: CharSequence): String {
    val text = raw.toString()
    return MeetingCode.parse(text)?.digits ?: text.filter { it in '0'..'9' }.take(MeetingCode.LENGTH)
}

/** Keeps only the meeting ID digits in the field's state. */
object MeetingIdInputTransformation : InputTransformation {
    override val keyboardOptions: KeyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number)

    override fun TextFieldBuffer.transformInput() {
        val digits = meetingIdDigits(asCharSequence())
        if (digits != asCharSequence().toString()) replace(0, length, digits)
    }
}

/** Shows the digits grouped 3-3-4; the cursor mapping is handled by the text field. */
object MeetingIdOutputTransformation : OutputTransformation {
    override fun TextFieldBuffer.transformOutput() {
        if (length > 6) insert(6, " ")
        if (length > 3) insert(3, " ")
    }
}
