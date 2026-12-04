package io.github.ezraanugrah.meetly.core.designsystem.component

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.ezraanugrah.meetly.core.designsystem.R
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme

internal data class AvatarTone(val background: Color, val content: Color)

// Pastel backgrounds with dark text (≥ 4.5 : 1), picked by name so a person keeps one color.
internal val avatarTones = listOf(
    AvatarTone(Color(0xFFEEEAFE), Color(0xFF24137A)),
    AvatarTone(Color(0xFFDDF5EA), Color(0xFF0E5133)),
    AvatarTone(Color(0xFFE1EBFE), Color(0xFF0F3A8C)),
    AvatarTone(Color(0xFFFDEFD9), Color(0xFF6B4100)),
)

/** Up to two initials from a display name ("Rina Putri" → "RP"). */
fun initialsOf(name: String): String =
    name.trim()
        .split(Regex("\\s+"))
        .filter { it.isNotEmpty() }
        .take(2)
        .joinToString("") { it.substring(0, it.offsetByCodePoints(0, 1)).uppercase() }

/**
 * Round avatar with initials. Photos (Google profile pictures) come with the image loader in a
 * later phase. Decorative by default: the name is usually shown next to it.
 */
@Composable
fun Avatar(
    name: String,
    modifier: Modifier = Modifier,
    size: Dp = 40.dp,
    describe: Boolean = false,
) {
    val tone = avatarTones[Math.floorMod(name.trim().lowercase().hashCode(), avatarTones.size)]
    val description = stringResource(R.string.ds_avatar_of, name)
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(tone.background)
            .clearAndSetSemantics { if (describe) contentDescription = description },
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = initialsOf(name),
            color = tone.content,
            style = MaterialTheme.typography.labelLarge.copy(fontSize = (size.value * 0.38f).sp),
        )
    }
}

enum class MeetlyRole { Host, CoHost, Guest }

/** Small role chip next to a participant's name. */
@Composable
fun RoleBadge(role: MeetlyRole, modifier: Modifier = Modifier) {
    val (label, background, content) = when (role) {
        MeetlyRole.Host -> Triple(R.string.ds_role_host, MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.onPrimaryContainer)
        MeetlyRole.CoHost -> Triple(R.string.ds_role_cohost, MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.colorScheme.primary)
        MeetlyRole.Guest -> Triple(R.string.ds_role_guest, MaterialTheme.colorScheme.surfaceVariant, MeetlyTheme.colors.textSecondary)
    }
    Surface(modifier = modifier, shape = MaterialTheme.shapes.extraSmall, color = background, contentColor = content) {
        Text(
            stringResource(label),
            style = MaterialTheme.typography.labelSmall,
            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
        )
    }
}

enum class MediaKind { Microphone, Camera }

/** Mic or camera state. "Off" changes both the icon shape and the color (never color alone). */
@Composable
fun MediaStateIcon(kind: MediaKind, on: Boolean, modifier: Modifier = Modifier, size: Dp = 20.dp) {
    val (icon, description) = when (kind) {
        MediaKind.Microphone -> if (on) MeetlyIcons.Mic to R.string.ds_mic_on else MeetlyIcons.MicOff to R.string.ds_mic_off
        MediaKind.Camera -> if (on) MeetlyIcons.Videocam to R.string.ds_camera_on else MeetlyIcons.VideocamOff to R.string.ds_camera_off
    }
    Icon(
        painter = painterResource(icon),
        contentDescription = stringResource(description),
        tint = if (on) MeetlyTheme.colors.textSecondary else MeetlyTheme.colors.danger,
        modifier = modifier.size(size),
    )
}
