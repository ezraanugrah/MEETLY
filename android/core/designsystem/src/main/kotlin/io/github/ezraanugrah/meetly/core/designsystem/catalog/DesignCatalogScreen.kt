package io.github.ezraanugrah.meetly.core.designsystem.catalog

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import io.github.ezraanugrah.meetly.core.designsystem.R
import io.github.ezraanugrah.meetly.core.designsystem.component.ActionTile
import io.github.ezraanugrah.meetly.core.designsystem.component.AppLanguage
import io.github.ezraanugrah.meetly.core.designsystem.component.Avatar
import io.github.ezraanugrah.meetly.core.designsystem.component.ComingSoonBadge
import io.github.ezraanugrah.meetly.core.designsystem.component.ConfirmDialog
import io.github.ezraanugrah.meetly.core.designsystem.component.ControlButton
import io.github.ezraanugrah.meetly.core.designsystem.component.EmptyState
import io.github.ezraanugrah.meetly.core.designsystem.component.FormError
import io.github.ezraanugrah.meetly.core.designsystem.component.IncomingChatBubble
import io.github.ezraanugrah.meetly.core.designsystem.component.LanguageToggle
import io.github.ezraanugrah.meetly.core.designsystem.component.LeaveButton
import io.github.ezraanugrah.meetly.core.designsystem.component.MediaKind
import io.github.ezraanugrah.meetly.core.designsystem.component.MediaStateIcon
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetingCard
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetingIdField
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetingIllustration
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyAccent
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButton
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButtonStyle
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyLogo
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyNavItem
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyNavigationBar
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyRole
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyTextField
import io.github.ezraanugrah.meetly.core.designsystem.component.MessageInput
import io.github.ezraanugrah.meetly.core.designsystem.component.MockUiBanner
import io.github.ezraanugrah.meetly.core.designsystem.component.OptionCard
import io.github.ezraanugrah.meetly.core.designsystem.component.OutgoingChatBubble
import io.github.ezraanugrah.meetly.core.designsystem.component.PagerIndicator
import io.github.ezraanugrah.meetly.core.designsystem.component.PasswordField
import io.github.ezraanugrah.meetly.core.designsystem.component.RoleBadge
import io.github.ezraanugrah.meetly.core.designsystem.component.SectionHeader
import io.github.ezraanugrah.meetly.core.designsystem.component.SegmentedTabs
import io.github.ezraanugrah.meetly.core.designsystem.component.SettingsRow
import io.github.ezraanugrah.meetly.core.designsystem.component.SocialButton
import io.github.ezraanugrah.meetly.core.designsystem.component.StatusBanner
import io.github.ezraanugrah.meetly.core.designsystem.component.StatusKind
import io.github.ezraanugrah.meetly.core.designsystem.component.SystemChatMessage
import io.github.ezraanugrah.meetly.core.designsystem.component.TextDivider
import io.github.ezraanugrah.meetly.core.designsystem.component.ToggleRow
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyRoomColors
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme

/**
 * Debug-only screen that shows every design-system component (docs/DESIGN_SYSTEM.md §6).
 * Theme and language switches are provided by the app through [actions].
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DesignCatalogScreen(
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    actions: @Composable RowScope.() -> Unit = {},
) {
    Scaffold(
        modifier = modifier,
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.ds_catalog_title), style = MaterialTheme.typography.titleLarge) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(painterResource(MeetlyIcons.ArrowBack), contentDescription = stringResource(R.string.ds_catalog_back))
                    }
                },
                actions = actions,
            )
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(horizontal = MeetlyTheme.spacing.screen, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(28.dp),
        ) {
            item { Section(R.string.ds_catalog_brand) { BrandSamples() } }
            item { Section(R.string.ds_catalog_colors) { ColorSamples() } }
            item { Section(R.string.ds_catalog_typography) { TypographySamples() } }
            item { Section(R.string.ds_catalog_buttons) { ButtonSamples() } }
            item { Section(R.string.ds_catalog_inputs) { InputSamples() } }
            item { Section(R.string.ds_catalog_cards) { CardSamples() } }
            item { Section(R.string.ds_catalog_identity) { IdentitySamples() } }
            item { Section(R.string.ds_catalog_navigation) { NavigationSamples() } }
            item { Section(R.string.ds_catalog_chat) { ChatSamples() } }
            item { Section(R.string.ds_catalog_room) { RoomSamples() } }
            item { Section(R.string.ds_catalog_feedback) { FeedbackSamples() } }
        }
    }
}

@Composable
private fun Section(title: Int, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
            stringResource(title),
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.semantics { heading() },
        )
        content()
    }
}

@Composable
private fun BrandSamples() {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        MeetlyLogo()
        Column {
            Text("Meetly", style = MaterialTheme.typography.displaySmall)
            Text(stringResource(R.string.ds_catalog_tagline), style = MaterialTheme.typography.bodyMedium, color = MeetlyTheme.colors.textSecondary)
        }
    }
    MeetingIllustration(Modifier.fillMaxWidth(0.7f))
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ColorSamples() {
    val scheme = MaterialTheme.colorScheme
    val extended = MeetlyTheme.colors
    // Token names are code identifiers, shown as-is for developers.
    val swatches = listOf(
        "primary" to scheme.primary,
        "onPrimary" to scheme.onPrimary,
        "primaryContainer" to scheme.primaryContainer,
        "success" to extended.success,
        "info" to extended.info,
        "warning" to extended.warning,
        "danger" to extended.danger,
        "background" to scheme.background,
        "surfaceContainer" to scheme.surfaceVariant,
        "outline" to scheme.outline,
        "textPrimary" to scheme.onBackground,
        "textSecondary" to extended.textSecondary,
        "room.background" to MeetlyRoomColors.background,
        "room.tile" to MeetlyRoomColors.tile,
        "room.control" to MeetlyRoomColors.control,
    )
    FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        swatches.forEach { (name, color) -> Swatch(name, color) }
    }
}

@Composable
private fun Swatch(name: String, color: Color) {
    Column(Modifier.width(104.dp)) {
        Box(
            Modifier
                .fillMaxWidth()
                .height(48.dp)
                .clip(MaterialTheme.shapes.small)
                .background(color)
                .border(1.dp, MaterialTheme.colorScheme.outline, MaterialTheme.shapes.small),
        )
        Text(name, style = MaterialTheme.typography.labelSmall, color = MeetlyTheme.colors.textSecondary)
    }
}

@Composable
private fun TypographySamples() {
    val type = MaterialTheme.typography
    val sample = stringResource(R.string.ds_catalog_sample_text)
    val styles: List<Pair<String, TextStyle>> = listOf(
        "displaySmall" to type.displaySmall,
        "headlineSmall" to type.headlineSmall,
        "titleLarge" to type.titleLarge,
        "titleMedium" to type.titleMedium,
        "bodyLarge" to type.bodyLarge,
        "bodyMedium" to type.bodyMedium,
        "bodySmall" to type.bodySmall,
        "labelLarge" to type.labelLarge,
        "labelMedium" to type.labelMedium,
        "labelSmall" to type.labelSmall,
    )
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        styles.forEach { (name, style) ->
            Text(name, style = type.labelSmall, color = MeetlyTheme.colors.textSecondary)
            Text(sample, style = style)
        }
    }
}

@Composable
private fun ButtonSamples() {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        MeetlyButton(stringResource(R.string.ds_catalog_get_started), onClick = {}, style = MeetlyButtonStyle.PrimaryPill, modifier = Modifier.fillMaxWidth())
        MeetlyButton(stringResource(R.string.ds_catalog_primary), onClick = {}, modifier = Modifier.fillMaxWidth(), leadingIcon = MeetlyIcons.Add)
        MeetlyButton(stringResource(R.string.ds_catalog_primary), onClick = {}, modifier = Modifier.fillMaxWidth(), loading = true)
        MeetlyButton(stringResource(R.string.ds_catalog_disabled), onClick = {}, modifier = Modifier.fillMaxWidth(), enabled = false)
        MeetlyButton(stringResource(R.string.ds_catalog_secondary), onClick = {}, style = MeetlyButtonStyle.Secondary, modifier = Modifier.fillMaxWidth())
        MeetlyButton(stringResource(R.string.ds_catalog_danger), onClick = {}, style = MeetlyButtonStyle.Danger, modifier = Modifier.fillMaxWidth())
        MeetlyButton(stringResource(R.string.ds_catalog_text_button), onClick = {}, style = MeetlyButtonStyle.Text)
        SocialButton(stringResource(R.string.ds_catalog_google), logo = MeetlyIcons.GoogleLogo, onClick = {})
        SocialButton(stringResource(R.string.ds_catalog_email), logo = MeetlyIcons.Mail, onClick = {}, tintLogo = true)
    }
}

@Composable
private fun InputSamples() {
    val name = rememberTextFieldState()
    val nameWithError = rememberTextFieldState()
    val password = rememberTextFieldState()
    val meetingId = rememberTextFieldState()
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        MeetingIdField(state = meetingId)
        MeetlyTextField(
            state = name,
            label = stringResource(R.string.ds_catalog_name_label),
            helperText = stringResource(R.string.ds_catalog_name_helper),
            leadingIcon = MeetlyIcons.Person,
        )
        MeetlyTextField(
            state = nameWithError,
            label = stringResource(R.string.ds_catalog_name_label),
            errorText = stringResource(R.string.ds_catalog_name_error),
        )
        PasswordField(state = password, label = stringResource(R.string.ds_catalog_password_label))
        MeetlyTextField(state = rememberTextFieldState(), label = stringResource(R.string.ds_catalog_disabled), enabled = false)
    }
}

@Composable
private fun CardSamples() {
    var waitingRoom by rememberSaveable { mutableStateOf(true) }
    var selectedOption by rememberSaveable { mutableIntStateOf(0) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            ActionTile(
                title = stringResource(R.string.ds_catalog_new_meeting),
                subtitle = stringResource(R.string.ds_catalog_new_meeting_sub),
                icon = MeetlyIcons.VideocamFilled,
                accent = MeetlyAccent.Primary,
                onClick = {},
                modifier = Modifier.weight(1f),
            )
            ActionTile(
                title = stringResource(R.string.ds_catalog_join_meeting),
                subtitle = stringResource(R.string.ds_catalog_join_meeting_sub),
                icon = MeetlyIcons.Add,
                accent = MeetlyAccent.Success,
                onClick = {},
                modifier = Modifier.weight(1f),
            )
        }
        ActionTile(
            title = stringResource(R.string.ds_catalog_schedule),
            subtitle = stringResource(R.string.ds_catalog_schedule_sub),
            icon = MeetlyIcons.CalendarMonth,
            accent = MeetlyAccent.Info,
            onClick = {},
            modifier = Modifier.fillMaxWidth(0.5f),
        )
        OptionCard(
            title = stringResource(R.string.ds_catalog_instant),
            subtitle = stringResource(R.string.ds_catalog_instant_sub),
            icon = MeetlyIcons.VideocamFilled,
            onClick = { selectedOption = 0 },
            selected = selectedOption == 0,
        )
        OptionCard(
            title = stringResource(R.string.ds_catalog_schedule),
            subtitle = stringResource(R.string.ds_catalog_schedule_sub),
            icon = MeetlyIcons.CalendarMonth,
            onClick = { selectedOption = 1 },
            selected = selectedOption == 1,
        )
        ToggleRow(
            title = stringResource(R.string.ds_catalog_waiting_room),
            subtitle = stringResource(R.string.ds_catalog_waiting_room_sub),
            icon = MeetlyIcons.Shield,
            checked = waitingRoom,
            onCheckedChange = { waitingRoom = it },
        )
        SettingsRow(
            title = stringResource(R.string.ds_catalog_language),
            icon = MeetlyIcons.Translate,
            value = stringResource(R.string.ds_catalog_language_value),
            onClick = {},
        )
        SectionHeader(
            title = stringResource(R.string.ds_catalog_upcoming),
            actionLabel = stringResource(R.string.ds_catalog_see_all),
            onAction = {},
        )
        MeetingCard(
            title = stringResource(R.string.ds_catalog_meeting_title),
            timeText = stringResource(R.string.ds_catalog_meeting_time),
            onJoin = {},
        )
    }
}

@Composable
private fun IdentitySamples() {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Avatar("Rina Putri", size = 32.dp)
            Avatar("Budi", size = 40.dp)
            Avatar("Alex Morgan", size = 56.dp)
            Avatar("Sari Wulandari", size = 96.dp)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            RoleBadge(MeetlyRole.Host)
            RoleBadge(MeetlyRole.CoHost)
            RoleBadge(MeetlyRole.Guest)
            Spacer(Modifier.width(8.dp))
            MediaStateIcon(MediaKind.Microphone, on = true)
            MediaStateIcon(MediaKind.Microphone, on = false)
            MediaStateIcon(MediaKind.Camera, on = true)
            MediaStateIcon(MediaKind.Camera, on = false)
        }
    }
}

@Composable
private fun NavigationSamples() {
    var tab by rememberSaveable { mutableIntStateOf(0) }
    var nav by rememberSaveable { mutableIntStateOf(0) }
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            LanguageToggle()
            LanguageToggle(current = AppLanguage.Indonesian, onClick = {})
        }
        PagerIndicator(pageCount = 3, currentPage = 1)
        SegmentedTabs(
            options = listOf(stringResource(R.string.ds_catalog_tab_everyone), stringResource(R.string.ds_catalog_tab_private)),
            selectedIndex = tab,
            onSelect = { tab = it },
        )
        Surface(shape = MaterialTheme.shapes.medium, border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)) {
            MeetlyNavigationBar(
                items = listOf(
                    MeetlyNavItem(stringResource(R.string.ds_catalog_nav_home), MeetlyIcons.Home, MeetlyIcons.HomeFilled),
                    MeetlyNavItem(stringResource(R.string.ds_catalog_nav_meetings), MeetlyIcons.Videocam, MeetlyIcons.VideocamFilled),
                    MeetlyNavItem(stringResource(R.string.ds_catalog_nav_profile), MeetlyIcons.Person, MeetlyIcons.PersonFilled),
                ),
                selectedIndex = nav,
                onSelect = { nav = it },
            )
        }
    }
}

@Composable
private fun ChatSamples() {
    val message = rememberTextFieldState()
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SystemChatMessage(stringResource(R.string.ds_catalog_chat_system))
        IncomingChatBubble(sender = "Rina Putri", time = "10:02", text = stringResource(R.string.ds_catalog_chat_in))
        OutgoingChatBubble(time = "10:03", text = stringResource(R.string.ds_catalog_chat_out))
        MessageInput(state = message, onSend = { message.clearText() })
    }
}

@Composable
private fun RoomSamples() {
    var micOn by rememberSaveable { mutableStateOf(true) }
    var cameraOn by rememberSaveable { mutableStateOf(false) }
    Surface(color = MeetlyRoomColors.background, shape = MaterialTheme.shapes.medium) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            StatusBanner(stringResource(R.string.ds_banner_reconnecting), StatusKind.Reconnecting)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                ControlButton(
                    icon = if (micOn) MeetlyIcons.Mic else MeetlyIcons.MicOff,
                    label = stringResource(R.string.ds_catalog_mic),
                    contentDescription = stringResource(if (micOn) R.string.ds_mic_on else R.string.ds_mic_off),
                    isOff = !micOn,
                    onClick = { micOn = !micOn },
                )
                ControlButton(
                    icon = if (cameraOn) MeetlyIcons.Videocam else MeetlyIcons.VideocamOff,
                    label = stringResource(R.string.ds_catalog_camera),
                    contentDescription = stringResource(if (cameraOn) R.string.ds_camera_on else R.string.ds_camera_off),
                    isOff = !cameraOn,
                    onClick = { cameraOn = !cameraOn },
                )
                ControlButton(
                    icon = MeetlyIcons.ScreenShare,
                    label = stringResource(R.string.ds_catalog_share),
                    comingSoon = true,
                    onClick = {},
                )
                ControlButton(icon = MeetlyIcons.Group, label = stringResource(R.string.ds_catalog_participants), onClick = {})
                LeaveButton(onClick = {})
            }
        }
    }
}

@Composable
private fun FeedbackSamples() {
    var showDialog by rememberSaveable { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        MockUiBanner()
        StatusBanner(stringResource(R.string.ds_banner_offline), StatusKind.Offline)
        FormError(stringResource(R.string.ds_catalog_form_error))
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(painterResource(MeetlyIcons.ScreenShare), contentDescription = null, modifier = Modifier.size(20.dp))
            Text(stringResource(R.string.ds_catalog_share), style = MaterialTheme.typography.bodyMedium)
            ComingSoonBadge()
        }
        TextDivider(stringResource(R.string.ds_or))
        EmptyState(
            icon = MeetlyIcons.History,
            title = stringResource(R.string.ds_catalog_empty_title),
            body = stringResource(R.string.ds_catalog_empty_body),
        )
        MeetlyButton(stringResource(R.string.ds_catalog_dialog_open), onClick = { showDialog = true }, style = MeetlyButtonStyle.Secondary)
    }
    if (showDialog) {
        ConfirmDialog(
            title = stringResource(R.string.ds_catalog_dialog_title),
            body = stringResource(R.string.ds_catalog_dialog_body),
            confirmLabel = stringResource(R.string.ds_catalog_dialog_confirm),
            dismissLabel = stringResource(R.string.ds_catalog_dialog_dismiss),
            onConfirm = { showDialog = false },
            onDismiss = { showDialog = false },
            destructive = true,
        )
    }
}
