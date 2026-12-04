package io.github.ezraanugrah.meetly.core.designsystem.component

import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme

/** Accent colors for icon tiles (Home action tiles use primary, success and info as in the reference). */
enum class MeetlyAccent { Primary, Success, Info, Warning, Danger }

internal data class AccentColors(val fill: Color, val onFill: Color)

@Composable
internal fun MeetlyAccent.colors(): AccentColors = when (this) {
    MeetlyAccent.Primary -> AccentColors(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.onPrimary)
    MeetlyAccent.Success -> AccentColors(MeetlyTheme.colors.success, MeetlyTheme.colors.onSuccess)
    MeetlyAccent.Info -> AccentColors(MeetlyTheme.colors.info, MeetlyTheme.colors.onInfo)
    MeetlyAccent.Warning -> AccentColors(MeetlyTheme.colors.warning, MeetlyTheme.colors.onWarning)
    MeetlyAccent.Danger -> AccentColors(MeetlyTheme.colors.danger, MeetlyTheme.colors.onDanger)
}

/**
 * Rounded square with an icon. [soft] uses the primary container (settings rows, toggles);
 * otherwise the accent fill (action tiles).
 */
@Composable
fun IconTile(
    @DrawableRes icon: Int,
    modifier: Modifier = Modifier,
    accent: MeetlyAccent = MeetlyAccent.Primary,
    soft: Boolean = false,
    size: Dp = 44.dp,
) {
    val colors = accent.colors()
    val background = if (soft) MaterialTheme.colorScheme.primaryContainer else colors.fill
    val tint = if (soft) MaterialTheme.colorScheme.onPrimaryContainer else colors.onFill
    Box(
        modifier = modifier
            .size(size)
            .clip(MaterialTheme.shapes.small)
            .background(background),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            painter = painterResource(icon),
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(size * 0.5f),
        )
    }
}
