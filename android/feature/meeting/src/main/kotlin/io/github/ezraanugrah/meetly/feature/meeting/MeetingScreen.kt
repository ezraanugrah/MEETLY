package io.github.ezraanugrah.meetly.feature.meeting

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.ezraanugrah.meetly.core.designsystem.component.FormError
import io.github.ezraanugrah.meetly.core.designsystem.component.LanguageToggle
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButton
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetingIdField
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButtonStyle
import io.github.ezraanugrah.meetly.core.designsystem.component.PasswordField
import io.github.ezraanugrah.meetly.core.designsystem.component.ToggleRow
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyRadius
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyRoomColors
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import io.github.ezraanugrah.meetly.core.domain.EndReason
import io.github.ezraanugrah.meetly.core.model.MeetingCode
import io.github.ezraanugrah.meetly.core.rtc.ParticipantVideo
import io.github.ezraanugrah.meetly.core.ui.message
import kotlinx.coroutines.launch

/** A meeting from New Meeting or Join until after it; [onClose] returns to Home. */
@Composable
fun MeetingRoute(onClose: () -> Unit, viewModel: MeetingViewModel = hiltViewModel()) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    when (val stage = state.stage) {
        MeetingStage.Creating -> CenteredMessage(title = stringResource(R.string.meeting_creating), busy = true)
        is MeetingStage.CreateFailed -> OutcomeScreen(
            title = stringResource(R.string.meeting_create_failed),
            body = stage.error.message(),
            primaryLabel = stringResource(R.string.meeting_retry),
            onPrimary = viewModel::retryCreate,
            onHome = onClose,
        )
        MeetingStage.PreJoin -> PreJoinRoute(state, viewModel, onClose)
        MeetingStage.Waiting -> {
            BackHandler(onBack = viewModel::cancelWaiting)
            WaitingScreen(onCancel = viewModel::cancelWaiting)
        }
        MeetingStage.InRoom -> MeetingRoomRoute(state, viewModel)
        is MeetingStage.NotAdmitted -> OutcomeScreen(
            title = stringResource(if (stage.denied) R.string.meeting_denied_title else R.string.meeting_expired_title),
            body = stringResource(if (stage.denied) R.string.meeting_denied_body else R.string.meeting_expired_body),
            primaryLabel = stringResource(R.string.meeting_ask_again),
            onPrimary = viewModel::askAgain,
            onHome = onClose,
        )
        is MeetingStage.Ended -> {
            val (title, body) = endText(stage.reason)
            val canRejoin = stage.reason == EndReason.Left || stage.reason == EndReason.ConnectionLost ||
                stage.reason == EndReason.Failed
            OutcomeScreen(
                title = title,
                body = body,
                primaryLabel = if (canRejoin) stringResource(R.string.meeting_rejoin) else null,
                onPrimary = viewModel::rejoin,
                onHome = onClose,
            )
        }
    }
}

@Composable
private fun endText(reason: EndReason): Pair<String, String?> = when (reason) {
    EndReason.Left -> stringResource(R.string.meeting_ended_left) to null
    EndReason.EndedByHost -> stringResource(R.string.meeting_ended_by_host) to null
    EndReason.Removed -> stringResource(R.string.meeting_ended_removed) to null
    EndReason.ConnectionLost ->
        stringResource(R.string.meeting_ended_connection) to stringResource(R.string.meeting_ended_connection_body)
    EndReason.Failed -> stringResource(R.string.meeting_ended_failed) to stringResource(R.string.meeting_ended_failed_body)
}

/** Asks for camera and microphone (plus Bluetooth and notifications where needed) once. */
@Composable
private fun PreJoinRoute(state: MeetingUiState, viewModel: MeetingViewModel, onClose: () -> Unit) {
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { results ->
        viewModel.onPermissions(
            cameraAllowed = results[Manifest.permission.CAMERA] ?: context.granted(Manifest.permission.CAMERA),
            microphoneAllowed = results[Manifest.permission.RECORD_AUDIO] ?: context.granted(Manifest.permission.RECORD_AUDIO),
        )
    }
    LaunchedEffect(Unit) {
        val wanted = callPermissions().filterNot { context.granted(it) }
        if (wanted.isEmpty()) {
            viewModel.onPermissions(cameraAllowed = true, microphoneAllowed = true)
        } else {
            launcher.launch(wanted.toTypedArray())
        }
    }
    DisposableEffect(Unit) {
        viewModel.onPreJoinVisible(true)
        onDispose { viewModel.onPreJoinVisible(false) }
    }
    PreJoinScreen(
        state = state,
        password = viewModel.password,
        onBack = onClose,
        onMicrophoneChange = { on ->
            if (on && state.microphoneAllowed != true) launcher.launch(arrayOf(Manifest.permission.RECORD_AUDIO))
            viewModel.setMicrophoneChoice(on)
        },
        onCameraChange = { on ->
            if (on && state.cameraAllowed != true) launcher.launch(arrayOf(Manifest.permission.CAMERA))
            viewModel.setCameraChoice(on)
        },
        onJoin = viewModel::join,
    )
}

private fun callPermissions(): List<String> = buildList {
    add(Manifest.permission.CAMERA)
    add(Manifest.permission.RECORD_AUDIO)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) add(Manifest.permission.BLUETOOTH_CONNECT)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) add(Manifest.permission.POST_NOTIFICATIONS)
}

private fun Context.granted(permission: String): Boolean =
    ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

@Composable
internal fun PreJoinScreen(
    state: MeetingUiState,
    password: TextFieldState,
    onBack: () -> Unit,
    onMicrophoneChange: (Boolean) -> Unit,
    onCameraChange: (Boolean) -> Unit,
    onJoin: () -> Unit,
) {
    val snackbar = remember { SnackbarHostState() }
    Scaffold(snackbarHost = { SnackbarHost(snackbar) }) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = MeetlyTheme.spacing.screen, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) {
                    Icon(painterResource(MeetlyIcons.ArrowBack), contentDescription = stringResource(R.string.meeting_back))
                }
                Spacer(Modifier.weight(1f))
                LanguageToggle()
            }
            Text(
                text = stringResource(if (state.created) R.string.meeting_prejoin_new_title else R.string.meeting_prejoin_title),
                style = MaterialTheme.typography.headlineSmall,
                modifier = Modifier.semantics { heading() },
            )
            state.code?.let { MeetingIdRow(it, snackbar) }
            CameraPreview(state, Modifier.fillMaxWidth().widthIn(max = 480.dp).aspectRatio(3f / 4f))
            ToggleRow(
                title = stringResource(R.string.meeting_microphone),
                checked = state.microphoneOn,
                onCheckedChange = onMicrophoneChange,
                icon = if (state.microphoneOn) MeetlyIcons.Mic else MeetlyIcons.MicOff,
            )
            ToggleRow(
                title = stringResource(R.string.meeting_camera),
                checked = state.cameraOn,
                onCheckedChange = onCameraChange,
                icon = if (state.cameraOn) MeetlyIcons.Videocam else MeetlyIcons.VideocamOff,
            )
            if (state.cameraAllowed == false || state.microphoneAllowed == false) {
                Text(
                    stringResource(R.string.meeting_permissions_off),
                    style = MaterialTheme.typography.bodySmall,
                    color = MeetlyTheme.colors.textSecondary,
                )
            }
            if (state.needsPassword) {
                PasswordField(state = password, label = stringResource(R.string.meeting_password), onKeyboardAction = { onJoin() })
            }
            state.error?.let { FormError(it.message()) }
            MeetlyButton(
                text = stringResource(if (state.created) R.string.meeting_start else R.string.meeting_join_now),
                onClick = onJoin,
                loading = state.joining,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(8.dp))
        }
    }
}

/** "Meeting ID 123 456 7890" with Share and Copy (FR-MEET-03). */
@Composable
private fun MeetingIdRow(code: MeetingCode, snackbar: SnackbarHostState) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val shareText = stringResource(R.string.meeting_share_text, code.formatted)
    val chooser = stringResource(R.string.meeting_share_chooser)
    val copied = stringResource(R.string.meeting_id_copied)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            stringResource(R.string.meeting_id, code.formatted),
            style = MaterialTheme.typography.titleMedium,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MeetlyButton(
                text = stringResource(R.string.meeting_share),
                onClick = {
                    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, shareText)
                    context.startActivity(Intent.createChooser(send, chooser))
                },
                style = MeetlyButtonStyle.Secondary,
                leadingIcon = MeetlyIcons.Share,
                modifier = Modifier.weight(1f),
            )
            MeetlyButton(
                text = stringResource(R.string.meeting_copy_id),
                onClick = {
                    context.getSystemService(ClipboardManager::class.java)
                        ?.setPrimaryClip(ClipData.newPlainText(chooser, code.formatted))
                    scope.launch {
                        snackbar.currentSnackbarData?.dismiss()
                        snackbar.showSnackbar(copied)
                    }
                },
                style = MeetlyButtonStyle.Secondary,
                leadingIcon = MeetlyIcons.ContentCopy,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun CameraPreview(state: MeetingUiState, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(MeetlyRadius.md))
            .background(MeetlyRoomColors.tile),
        contentAlignment = Alignment.Center,
    ) {
        val preview = state.preview
        if (preview != null && state.cameraOn) {
            ParticipantVideo(preview, Modifier.fillMaxSize())
        } else {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(
                    painterResource(MeetlyIcons.VideocamOff),
                    contentDescription = null,
                    tint = MeetlyRoomColors.onControl,
                    modifier = Modifier.size(40.dp),
                )
                Text(
                    stringResource(R.string.meeting_camera_off_preview),
                    color = MeetlyRoomColors.onControl,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
    }
}

@Composable
internal fun WaitingScreen(onCancel: () -> Unit) {
    CenteredMessage(
        title = stringResource(R.string.meeting_waiting_title),
        body = stringResource(R.string.meeting_waiting_body),
        busy = true,
    ) {
        MeetlyButton(
            text = stringResource(R.string.meeting_cancel),
            onClick = onCancel,
            style = MeetlyButtonStyle.Secondary,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** A page after something ended: what happened, an optional next step, and Home. */
@Composable
internal fun OutcomeScreen(
    title: String,
    body: String?,
    primaryLabel: String?,
    onPrimary: () -> Unit,
    onHome: () -> Unit,
) {
    BackHandler(onBack = onHome)
    CenteredMessage(title = title, body = body) {
        if (primaryLabel != null) {
            MeetlyButton(text = primaryLabel, onClick = onPrimary, modifier = Modifier.fillMaxWidth())
        }
        MeetlyButton(
            text = stringResource(R.string.meeting_home),
            onClick = onHome,
            style = if (primaryLabel != null) MeetlyButtonStyle.Secondary else MeetlyButtonStyle.Primary,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun CenteredMessage(
    title: String,
    body: String? = null,
    busy: Boolean = false,
    actions: @Composable () -> Unit = {},
) {
    Scaffold { padding ->
        Box(Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.Center) {
            Column(
                modifier = Modifier
                    .widthIn(max = 420.dp)
                    .padding(PaddingValues(horizontal = MeetlyTheme.spacing.screen)),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                if (busy) CircularProgressIndicator()
                Text(
                    title,
                    style = MaterialTheme.typography.titleLarge,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.semantics { heading() },
                )
                if (body != null) {
                    Text(
                        body,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MeetlyTheme.colors.textSecondary,
                        textAlign = TextAlign.Center,
                    )
                }
                Spacer(Modifier.height(8.dp))
                actions()
            }
        }
    }
}

/** Join by meeting ID (FR-MEET-04): spaces, dashes and pasted links are accepted. */
@Composable
fun JoinMeetingScreen(onBack: () -> Unit, onContinue: (code: String) -> Unit) {
    val field = remember { TextFieldState() }
    val code = MeetingCode.parse(field.text.toString())
    var showError by remember { mutableStateOf(false) }
    val submit = {
        if (code != null) onContinue(code.digits) else showError = true
    }
    Scaffold { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = MeetlyTheme.spacing.screen, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) {
                    Icon(painterResource(MeetlyIcons.ArrowBack), contentDescription = stringResource(R.string.meeting_back))
                }
                Spacer(Modifier.weight(1f))
                LanguageToggle()
            }
            Text(
                stringResource(R.string.meeting_join_title),
                style = MaterialTheme.typography.headlineSmall,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                stringResource(R.string.meeting_join_body),
                style = MaterialTheme.typography.bodyMedium,
                color = MeetlyTheme.colors.textSecondary,
            )
            MeetingIdField(
                state = field,
                showError = showError && code == null,
                imeAction = ImeAction.Go,
                onKeyboardAction = { submit() },
            )
            if (showError && code == null) FormError(stringResource(R.string.meeting_join_invalid))
            MeetlyButton(
                text = stringResource(R.string.meeting_continue),
                onClick = submit,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Preview
@Composable
private fun WaitingPreview() {
    MeetlyTheme { WaitingScreen(onCancel = {}) }
}

@Preview
@Composable
private fun EndedPreview() {
    MeetlyTheme {
        OutcomeScreen(
            title = "Connection lost",
            body = "Meetly couldn't reconnect. Check your internet and rejoin.",
            primaryLabel = "Rejoin",
            onPrimary = {},
            onHome = {},
        )
    }
}
