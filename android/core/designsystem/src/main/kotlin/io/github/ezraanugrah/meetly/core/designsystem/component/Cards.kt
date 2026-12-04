package io.github.ezraanugrah.meetly.core.designsystem.component

import androidx.annotation.DrawableRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.ezraanugrah.meetly.core.designsystem.R
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme

/** Card frame shared by tiles and cards: surface color, thin outline, no shadow. */
@Composable
private fun OutlinedCard(
    onClick: (() -> Unit)?,
    modifier: Modifier,
    selected: Boolean = false,
    content: @Composable () -> Unit,
) {
    val border = if (selected) {
        BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary)
    } else {
        BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
    }
    val color = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface
    if (onClick != null) {
        Surface(onClick = onClick, modifier = modifier, shape = MaterialTheme.shapes.medium, color = color, border = border, content = content)
    } else {
        Surface(modifier = modifier, shape = MaterialTheme.shapes.medium, color = color, border = border, content = content)
    }
}

/** Home dashboard tile: colored icon, title and subtitle (2 × 2 grid in the reference). */
@Composable
fun ActionTile(
    title: String,
    subtitle: String,
    @DrawableRes icon: Int,
    accent: MeetlyAccent,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    OutlinedCard(onClick = onClick, modifier = modifier) {
        Column(Modifier.padding(16.dp)) {
            IconTile(icon = icon, accent = accent)
            Spacer(Modifier.size(12.dp))
            Text(title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = MeetlyTheme.colors.textSecondary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/** Large choice card (Create Meeting: "Start Instant Meeting" / "Schedule for Later"). */
@Composable
fun OptionCard(
    title: String,
    subtitle: String,
    @DrawableRes icon: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    selected: Boolean = false,
) {
    OutlinedCard(
        onClick = onClick,
        modifier = modifier
            .fillMaxWidth()
            .semantics { this.selected = selected },
        selected = selected,
    ) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            IconTile(icon = icon, soft = !selected)
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MeetlyTheme.colors.textSecondary)
            }
            Icon(
                painterResource(MeetlyIcons.ChevronRight),
                contentDescription = null,
                tint = MeetlyTheme.colors.textSecondary,
            )
        }
    }
}

/** Setting with a switch; the whole row toggles it (meeting options). */
@Composable
fun ToggleRow(
    title: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    @DrawableRes icon: Int? = null,
    enabled: Boolean = true,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .toggleable(value = checked, enabled = enabled, role = Role.Switch, onValueChange = onCheckedChange)
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            IconTile(icon = icon, soft = true, size = 40.dp)
            Spacer(Modifier.width(12.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            if (subtitle != null) {
                Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MeetlyTheme.colors.textSecondary)
            }
        }
        Spacer(Modifier.width(12.dp))
        Switch(checked = checked, onCheckedChange = null, enabled = enabled)
    }
}

/** Profile/settings row: icon, title, current value and a chevron. */
@Composable
fun SettingsRow(
    title: String,
    @DrawableRes icon: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    value: String? = null,
) {
    Surface(onClick = onClick, modifier = modifier.fillMaxWidth(), color = MaterialTheme.colorScheme.surface) {
        Row(
            Modifier
                .heightIn(min = 56.dp)
                .padding(vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconTile(icon = icon, soft = true, size = 40.dp)
            Spacer(Modifier.width(12.dp))
            Text(title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
            if (value != null) {
                Text(value, style = MaterialTheme.typography.bodyMedium, color = MeetlyTheme.colors.textSecondary)
                Spacer(Modifier.width(4.dp))
            }
            Icon(
                painterResource(MeetlyIcons.ChevronRight),
                contentDescription = null,
                tint = MeetlyTheme.colors.textSecondary,
            )
        }
    }
}

/** Meeting summary with an optional Join button (upcoming meetings, history). */
@Composable
fun MeetingCard(
    title: String,
    timeText: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    onJoin: (() -> Unit)? = null,
    onClick: (() -> Unit)? = null,
) {
    OutlinedCard(onClick = onClick, modifier = modifier.fillMaxWidth()) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            IconTile(icon = MeetlyIcons.Event, soft = true)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(timeText, style = MaterialTheme.typography.bodySmall, color = MeetlyTheme.colors.textSecondary)
                if (subtitle != null) {
                    Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MeetlyTheme.colors.textSecondary)
                }
            }
            if (onJoin != null) {
                Spacer(Modifier.width(8.dp))
                Button(onClick = onJoin, shape = MaterialTheme.shapes.small) {
                    Text(stringResource(R.string.ds_join), style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}

/** Section title with an optional action on the right ("Upcoming meetings · See all"). */
@Composable
fun SectionHeader(
    title: String,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(
            title,
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier
                .weight(1f)
                .semantics { heading() },
        )
        if (actionLabel != null && onAction != null) {
            TextButton(onClick = onAction) { Text(actionLabel, style = MaterialTheme.typography.labelLarge) }
        }
    }
}
