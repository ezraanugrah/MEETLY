package io.github.ezraanugrah.meetly.feature.meeting

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import io.github.ezraanugrah.meetly.core.designsystem.component.ControlButton
import io.github.ezraanugrah.meetly.core.designsystem.component.LeaveButton
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetingTopBar
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyRole
import io.github.ezraanugrah.meetly.core.designsystem.component.PagerIndicator
import io.github.ezraanugrah.meetly.core.designsystem.component.SpeakerLayout
import io.github.ezraanugrah.meetly.core.designsystem.component.StatusBanner
import io.github.ezraanugrah.meetly.core.designsystem.component.StatusKind
import io.github.ezraanugrah.meetly.core.designsystem.component.VideoGrid
import io.github.ezraanugrah.meetly.core.designsystem.component.VideoTile
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyRoomColors
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import io.github.ezraanugrah.meetly.core.domain.AudioOutput
import io.github.ezraanugrah.meetly.core.domain.AudioRoute
import io.github.ezraanugrah.meetly.core.domain.CallState
import io.github.ezraanugrah.meetly.core.domain.ParticipantState
import io.github.ezraanugrah.meetly.core.domain.VideoHandle
import io.github.ezraanugrah.meetly.core.model.MeetingCode
import io.github.ezraanugrah.meetly.core.model.MeetingRole
import io.github.ezraanugrah.meetly.core.rtc.ParticipantVideo
import io.github.ezraanugrah.meetly.core.ui.message
import kotlinx.coroutines.delay

/** What the room's controls do; one object so the screen stays previewable. */
internal class RoomActions(
    val toggleMicrophone: () -> Unit,
    val toggleCamera: () -> Unit,
    val switchCamera: () -> Unit,
    val selectAudioOutput: (AudioOutput) -> Unit,
    val setLayout: (RoomLayout) -> Unit,
    val pin: (String?) -> Unit,
    val leave: () -> Unit,
    val endForEveryone: () -> Unit,
    val dismissError: () -> Unit,
)

@Composable
internal fun MeetingRoomRoute(state: MeetingUiState, viewModel: MeetingViewModel) {
    // The screen stays on during a call.
    val view = LocalView.current
    DisposableEffect(view) {
        view.keepScreenOn = true
        onDispose { view.keepScreenOn = false }
    }
    MeetingRoomScreen(
        state = state,
        actions = RoomActions(
            toggleMicrophone = viewModel::toggleMicrophone,
            toggleCamera = viewModel::toggleCamera,
            switchCamera = viewModel::switchCamera,
            selectAudioOutput = viewModel::selectAudioOutput,
            setLayout = viewModel::setLayout,
            pin = viewModel::pin,
            leave = viewModel::leave,
            endForEveryone = viewModel::endForEveryone,
            dismissError = viewModel::dismissError,
        ),
    )
}

@Composable
internal fun MeetingRoomScreen(state: MeetingUiState, actions: RoomActions) {
    var askLeave by rememberSaveable { mutableStateOf(false) }
    BackHandler { askLeave = true }
    Box(
        Modifier
            .fillMaxSize()
            .background(MeetlyRoomColors.background)
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        Column(Modifier.fillMaxSize()) {
            RoomTopBar(state, actions)
            when (state.call) {
                CallState.Reconnecting -> StatusBanner(
                    text = stringResource(R.string.meeting_reconnecting),
                    kind = StatusKind.Reconnecting,
                    modifier = Modifier.padding(horizontal = 12.dp),
                )
                CallState.Connecting, CallState.Idle -> StatusBanner(
                    text = stringResource(R.string.meeting_connecting),
                    kind = StatusKind.Info,
                    modifier = Modifier.padding(horizontal = 12.dp),
                )
                else -> Unit
            }
            state.error?.let { error ->
                StatusBanner(
                    text = error.message(),
                    kind = StatusKind.Offline,
                    modifier = Modifier
                        .padding(horizontal = 12.dp, vertical = 4.dp)
                        .clickable(onClick = actions.dismissError),
                )
            }
            Box(Modifier.weight(1f).fillMaxWidth().padding(8.dp)) {
                when (state.layout) {
                    RoomLayout.Gallery -> Gallery(state, actions)
                    RoomLayout.Speaker -> Speaker(state, actions)
                }
            }
            ControlBar(state, actions, onLeave = { askLeave = true })
        }
    }
    if (askLeave) {
        LeaveDialog(
            isHost = state.isHost,
            ending = state.ending,
            onLeave = {
                askLeave = false
                actions.leave()
            },
            onEndForEveryone = {
                askLeave = false
                actions.endForEveryone()
            },
            onStay = { askLeave = false },
        )
    }
}

@Composable
private fun RoomTopBar(state: MeetingUiState, actions: RoomActions) {
    val elapsed by produceState(initialValue = 0L, state.connectedAtMillis) {
        val start = state.connectedAtMillis ?: return@produceState
        while (true) {
            value = (System.currentTimeMillis() - start).coerceAtLeast(0)
            delay(1_000)
        }
    }
    val people = pluralStringResource(R.plurals.meeting_people, state.participants.size, state.participants.size)
    val title = state.title ?: state.code?.formatted.orEmpty()
    MeetingTopBar(
        title = title,
        status = stringResource(R.string.meeting_status, formatElapsed(elapsed), people),
    ) {
        val speaker = state.layout == RoomLayout.Speaker
        IconButton(onClick = {
            if (speaker) actions.pin(null)
            actions.setLayout(if (speaker) RoomLayout.Gallery else RoomLayout.Speaker)
        }) {
            Icon(
                painterResource(if (speaker) MeetlyIcons.GridView else MeetlyIcons.Person),
                contentDescription = stringResource(
                    if (speaker) R.string.meeting_layout_gallery else R.string.meeting_layout_speaker,
                ),
                tint = MeetlyRoomColors.onControl,
            )
        }
    }
}

/** `m:ss`, or `h:mm:ss` from an hour on. */
internal fun formatElapsed(millis: Long): String {
    val seconds = millis / 1_000
    val h = seconds / 3_600
    val m = (seconds % 3_600) / 60
    val s = seconds % 60
    return if (h > 0) "%d:%02d:%02d".format(h, m, s) else "%d:%02d".format(m, s)
}

@Composable
private fun Gallery(state: MeetingUiState, actions: RoomActions) {
    val pages = state.pages
    if (pages.isEmpty()) return
    val pager = rememberPagerState { pages.size }
    Column(Modifier.fillMaxSize()) {
        HorizontalPager(state = pager, modifier = Modifier.weight(1f).fillMaxWidth()) { index ->
            val page = pages.getOrElse(index) { emptyList() }
            // Only tiles on the shown page are composed, so only they receive video (FR-VIEW-01).
            VideoGrid(count = page.size, modifier = Modifier.fillMaxSize()) { tileIndex, tileModifier ->
                val person = page[tileIndex]
                val pinLabel = stringResource(R.string.meeting_pin, person.name)
                Participant(
                    person = person,
                    modifier = tileModifier.clickable(onClickLabel = pinLabel) { actions.pin(person.id) },
                )
            }
        }
        if (pages.size > 1) {
            PagerIndicator(
                pageCount = pages.size,
                currentPage = pager.currentPage,
                modifier = Modifier.align(Alignment.CenterHorizontally).padding(top = 8.dp),
            )
        }
    }
}

@Composable
private fun Speaker(state: MeetingUiState, actions: RoomActions) {
    val featured = state.featured ?: return
    val local = state.local
    SpeakerLayout(
        main = { modifier ->
            Participant(
                person = featured,
                fill = false,
                avatarSize = 120,
                modifier = modifier.clickable(onClickLabel = stringResource(R.string.meeting_unpin)) {
                    actions.pin(null)
                },
            )
        },
        selfView = if (local != null && local.id != featured.id) {
            { modifier -> Participant(person = local, avatarSize = 40, showLabel = false, modifier = modifier) }
        } else {
            null
        },
        modifier = Modifier.fillMaxSize(),
    )
}

@Composable
private fun Participant(
    person: ParticipantState,
    modifier: Modifier = Modifier,
    fill: Boolean = true,
    avatarSize: Int = 72,
    showLabel: Boolean = true,
) {
    val name = if (person.isLocal) stringResource(R.string.meeting_you, person.name) else person.name
    VideoTile(
        name = name,
        microphoneOn = person.microphoneOn,
        speaking = person.speaking,
        role = person.badge(),
        avatarSize = avatarSize.dp,
        showLabel = showLabel,
        video = person.video?.let { video -> { RoomVideo(video, fill) } },
        modifier = modifier,
    )
}

@Composable
private fun RoomVideo(video: VideoHandle, fill: Boolean) {
    ParticipantVideo(video, Modifier.fillMaxSize(), fill = fill)
}

private fun ParticipantState.badge(): MeetlyRole? = when {
    role == MeetingRole.Host -> MeetlyRole.Host
    role == MeetingRole.Cohost -> MeetlyRole.CoHost
    isGuest -> MeetlyRole.Guest
    else -> null
}

@Composable
private fun ControlBar(state: MeetingUiState, actions: RoomActions, onLeave: () -> Unit) {
    val local = state.local
    val micOn = local?.microphoneOn ?: false
    val cameraOn = local?.cameraOn ?: false
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 8.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.SpaceEvenly,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ControlButton(
            icon = if (micOn) MeetlyIcons.Mic else MeetlyIcons.MicOff,
            label = stringResource(R.string.meeting_control_mic),
            onClick = actions.toggleMicrophone,
            isOff = !micOn,
            contentDescription = stringResource(if (micOn) R.string.meeting_mic_turn_off else R.string.meeting_mic_turn_on),
        )
        ControlButton(
            icon = if (cameraOn) MeetlyIcons.Videocam else MeetlyIcons.VideocamOff,
            label = stringResource(R.string.meeting_control_camera),
            onClick = actions.toggleCamera,
            isOff = !cameraOn,
            contentDescription = stringResource(
                if (cameraOn) R.string.meeting_camera_turn_off else R.string.meeting_camera_turn_on,
            ),
        )
        if (cameraOn) {
            ControlButton(
                icon = MeetlyIcons.Cameraswitch,
                label = stringResource(R.string.meeting_control_switch),
                onClick = actions.switchCamera,
                contentDescription = stringResource(R.string.meeting_switch_camera),
            )
        }
        AudioControl(state.audioRoute, actions.selectAudioOutput)
        ControlButton(
            icon = MeetlyIcons.ScreenShare,
            label = stringResource(R.string.meeting_control_share),
            onClick = {},
            comingSoon = true,
            contentDescription = stringResource(R.string.meeting_share_screen),
        )
        LeaveButton(onClick = onLeave, label = stringResource(R.string.meeting_leave))
    }
}

/** Speaker, earpiece and headsets (FR-CTRL-04); a headset that connects takes over by itself. */
@Composable
private fun AudioControl(route: AudioRoute, onSelect: (AudioOutput) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        ControlButton(
            icon = route.selected.icon(),
            label = stringResource(R.string.meeting_control_audio),
            onClick = { open = true },
            contentDescription = stringResource(R.string.meeting_audio_output),
        )
        DropdownMenu(expanded = open && route.available.isNotEmpty(), onDismissRequest = { open = false }) {
            route.available.forEach { output ->
                DropdownMenuItem(
                    text = { Text(stringResource(output.label())) },
                    leadingIcon = { Icon(painterResource(output.icon()), contentDescription = null) },
                    trailingIcon = if (output == route.selected) {
                        { Icon(painterResource(MeetlyIcons.Check), contentDescription = null) }
                    } else {
                        null
                    },
                    onClick = {
                        open = false
                        onSelect(output)
                    },
                )
            }
        }
    }
}

private fun AudioOutput?.icon(): Int = when (this) {
    AudioOutput.Earpiece -> MeetlyIcons.PhoneInTalk
    AudioOutput.WiredHeadset -> MeetlyIcons.Headphones
    AudioOutput.Bluetooth -> MeetlyIcons.Bluetooth
    AudioOutput.Speaker, null -> MeetlyIcons.VolumeUp
}

private fun AudioOutput.label(): Int = when (this) {
    AudioOutput.Speaker -> R.string.meeting_audio_speaker
    AudioOutput.Earpiece -> R.string.meeting_audio_earpiece
    AudioOutput.WiredHeadset -> R.string.meeting_audio_wired
    AudioOutput.Bluetooth -> R.string.meeting_audio_bluetooth
}

/** Leave; the host may also end the meeting for everyone. */
@Composable
private fun LeaveDialog(
    isHost: Boolean,
    ending: Boolean,
    onLeave: () -> Unit,
    onEndForEveryone: () -> Unit,
    onStay: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onStay,
        title = { Text(stringResource(R.string.meeting_leave_title), style = MaterialTheme.typography.titleLarge) },
        text = {
            Text(
                stringResource(if (isHost) R.string.meeting_leave_body_host else R.string.meeting_leave_body),
                style = MaterialTheme.typography.bodyMedium,
            )
        },
        confirmButton = {
            Column(horizontalAlignment = Alignment.End) {
                if (isHost) {
                    TextButton(onClick = onEndForEveryone, enabled = !ending) {
                        Text(
                            stringResource(R.string.meeting_end_for_everyone),
                            color = MeetlyTheme.colors.danger,
                            style = MaterialTheme.typography.labelLarge,
                        )
                    }
                }
                TextButton(onClick = onLeave) {
                    Text(stringResource(R.string.meeting_leave), style = MaterialTheme.typography.labelLarge)
                }
                TextButton(onClick = onStay) {
                    Text(stringResource(R.string.meeting_stay), style = MaterialTheme.typography.labelLarge)
                }
            }
        },
        shape = MaterialTheme.shapes.large,
        containerColor = MaterialTheme.colorScheme.surface,
    )
}

@Preview(widthDp = 360, heightDp = 720)
@Composable
private fun RoomPreview() {
    val people = listOf("Rina Kartika", "Budi Santoso", "Ayu Lestari", "Dimas Pratama", "Sari Wulandari")
        .mapIndexed { index, name ->
            ParticipantState(
                id = "m_$index",
                name = name,
                role = if (index == 0) MeetingRole.Host else MeetingRole.Participant,
                isGuest = index == 3,
                isLocal = index == 0,
                microphoneOn = index != 2,
                cameraOn = false,
                speaking = index == 1,
                video = null,
            )
        }
    MeetlyTheme {
        MeetingRoomScreen(
            state = MeetingUiState(
                stage = MeetingStage.InRoom,
                code = MeetingCode.parse("1234567890"),
                title = "Rina's meeting",
                role = MeetingRole.Host,
                call = CallState.Connected,
                participants = people,
                audioRoute = AudioRoute(listOf(AudioOutput.Speaker, AudioOutput.Earpiece), AudioOutput.Speaker),
                connectedAtMillis = 0,
            ),
            actions = RoomActions({}, {}, {}, {}, {}, {}, {}, {}, {}),
        )
    }
}
