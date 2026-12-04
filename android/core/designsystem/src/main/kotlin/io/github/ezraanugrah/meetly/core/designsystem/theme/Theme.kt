package io.github.ezraanugrah.meetly.core.designsystem.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf

private val LocalMeetlyColors = staticCompositionLocalOf { LightExtendedColors }

/**
 * Meetly's theme: brand purple, Plus Jakarta Sans, rounded shapes. No dynamic (wallpaper) color,
 * so the brand looks the same on every phone.
 */
@Composable
fun MeetlyTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    CompositionLocalProvider(
        LocalMeetlyColors provides if (darkTheme) DarkExtendedColors else LightExtendedColors,
    ) {
        MaterialTheme(
            colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme,
            typography = MeetlyTypography,
            shapes = MeetlyShapes,
            content = content,
        )
    }
}

/** Access to Meetly tokens that Material 3 does not have. */
object MeetlyTheme {
    val colors: MeetlyExtendedColors
        @Composable @ReadOnlyComposable get() = LocalMeetlyColors.current

    val spacing: MeetlySpacing get() = MeetlySpacing
    val radius: MeetlyRadius get() = MeetlyRadius
    val room: MeetlyRoomColors get() = MeetlyRoomColors
}
