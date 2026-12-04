package io.github.ezraanugrah.meetly.core.designsystem.component

import androidx.annotation.DrawableRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.ezraanugrah.meetly.core.designsystem.R
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme

enum class MeetlyButtonStyle {
    /** Main action of a screen. */
    Primary,

    /** Fully rounded primary button ("Get Started" on the splash). */
    PrimaryPill,

    /** Outlined, for secondary actions. */
    Secondary,

    /** Text only, for low-emphasis actions. */
    Text,

    /** Destructive actions such as "End meeting for all". */
    Danger,
}

/**
 * Meetly's button. While [loading] it shows a spinner, ignores taps and keeps its width
 * (the label stays in the layout, invisible).
 */
@Composable
fun MeetlyButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    style: MeetlyButtonStyle = MeetlyButtonStyle.Primary,
    enabled: Boolean = true,
    loading: Boolean = false,
    @DrawableRes leadingIcon: Int? = null,
) {
    val shape = if (style == MeetlyButtonStyle.PrimaryPill) CircleShape else MaterialTheme.shapes.small
    val isEnabled = enabled && !loading
    val sized = modifier.heightIn(min = if (style == MeetlyButtonStyle.Text) 48.dp else 52.dp)
    val padding = PaddingValues(horizontal = 20.dp, vertical = 12.dp)
    val loadingLabel = stringResource(R.string.ds_loading)
    val content: @Composable RowScope.() -> Unit = {
        Box(contentAlignment = Alignment.Center) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.alpha(if (loading) 0f else 1f),
            ) {
                if (leadingIcon != null) {
                    Icon(painterResource(leadingIcon), contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                }
                Text(text, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (loading) {
                CircularProgressIndicator(
                    modifier = Modifier
                        .size(20.dp)
                        .semantics { contentDescription = loadingLabel },
                    strokeWidth = 2.dp,
                    color = LocalContentColor.current,
                )
            }
        }
    }
    when (style) {
        MeetlyButtonStyle.Primary, MeetlyButtonStyle.PrimaryPill -> Button(
            onClick = onClick,
            modifier = sized,
            enabled = isEnabled,
            shape = shape,
            contentPadding = padding,
            content = content,
        )
        MeetlyButtonStyle.Secondary -> OutlinedButton(
            onClick = onClick,
            modifier = sized,
            enabled = isEnabled,
            shape = shape,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.onSurface),
            contentPadding = padding,
            content = content,
        )
        MeetlyButtonStyle.Text -> TextButton(
            onClick = onClick,
            modifier = sized,
            enabled = isEnabled,
            shape = shape,
            contentPadding = padding,
            content = content,
        )
        MeetlyButtonStyle.Danger -> Button(
            onClick = onClick,
            modifier = sized,
            enabled = isEnabled,
            shape = shape,
            colors = ButtonDefaults.buttonColors(
                containerColor = MeetlyTheme.colors.danger,
                contentColor = MeetlyTheme.colors.onDanger,
            ),
            contentPadding = padding,
            content = content,
        )
    }
}

/**
 * Full-width outlined sign-in button with a leading logo. Brand logos such as Google's are drawn
 * in their own colors ([tintLogo] = false); plain icons follow the text color.
 */
@Composable
fun SocialButton(
    text: String,
    @DrawableRes logo: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    tintLogo: Boolean = false,
    enabled: Boolean = true,
) {
    OutlinedButton(
        onClick = onClick,
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp),
        enabled = enabled,
        shape = MaterialTheme.shapes.small,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.onSurface),
    ) {
        if (tintLogo) {
            Icon(painterResource(logo), contentDescription = null, modifier = Modifier.size(20.dp))
        } else {
            Image(painterResource(logo), contentDescription = null, modifier = Modifier.size(20.dp))
        }
        Spacer(Modifier.width(12.dp))
        Text(text, style = MaterialTheme.typography.labelLarge)
    }
}
