package io.github.ezraanugrah.meetly.core.designsystem.component

import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.dp
import io.github.ezraanugrah.meetly.core.designsystem.R
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyRadius
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyRoomColors

/**
 * Meeting-room control (Mic, Camera, Share, Participants, More). Always on the dark room
 * background. [isOff] shows the "off" state (pass the matching "off" icon too); a [comingSoon]
 * control is shown but disabled, and says so to screen readers.
 */
@Composable
fun ControlButton(
    @DrawableRes icon: Int,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    isOff: Boolean = false,
    comingSoon: Boolean = false,
    contentDescription: String = label,
) {
    val enabled = !comingSoon
    val soon = stringResource(R.string.ds_coming_soon)
    val description = if (comingSoon) "$contentDescription, $soon" else contentDescription
    Column(
        modifier = modifier
            .widthIn(min = 56.dp)
            .clip(RoundedCornerShape(MeetlyRadius.sm))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            // The clickable above carries role, click and disabled state; this names it.
            .clearAndSetSemantics { this.contentDescription = description }
            .alpha(if (enabled) 1f else 0.38f)
            .padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier
                .size(48.dp)
                .clip(RoundedCornerShape(MeetlyRadius.sm))
                .background(MeetlyRoomColors.control),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                painterResource(icon),
                contentDescription = null,
                tint = if (isOff) MeetlyRoomColors.off else MeetlyRoomColors.onControl,
            )
        }
        Spacer(Modifier.height(4.dp))
        Text(label, style = MaterialTheme.typography.labelSmall, color = MeetlyRoomColors.onControl, maxLines = 1)
    }
}

/** Red Leave button, always the right-most control. */
@Composable
fun LeaveButton(onClick: () -> Unit, modifier: Modifier = Modifier, label: String = stringResource(R.string.ds_leave)) {
    Column(
        modifier = modifier
            .widthIn(min = 56.dp)
            .clip(RoundedCornerShape(MeetlyRadius.sm))
            .clickable(role = Role.Button, onClick = onClick)
            .clearAndSetSemantics { contentDescription = label }
            .padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier
                .size(48.dp)
                .clip(CircleShape)
                .background(MeetlyRoomColors.leave),
            contentAlignment = Alignment.Center,
        ) {
            Icon(painterResource(MeetlyIcons.CallEnd), contentDescription = null, tint = Color.White)
        }
        Spacer(Modifier.height(4.dp))
        Text(label, style = MaterialTheme.typography.labelSmall, color = MeetlyRoomColors.onControl, maxLines = 1)
    }
}
