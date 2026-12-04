package io.github.ezraanugrah.meetly.core.designsystem.theme

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color

/**
 * Color tokens from docs/DESIGN_SYSTEM.md §2.
 *
 * Screens read colors through [MeetlyTheme] (Material roles plus [MeetlyExtendedColors]),
 * never from this palette directly. `ColorContrastTest` checks every text and icon pair.
 */
internal object MeetlyPalette {
    // Light
    val PrimaryLight = Color(0xFF6C4CE6)
    val OnPrimaryLight = Color(0xFFFFFFFF)
    val PrimaryContainerLight = Color(0xFFEEEAFE)
    val OnPrimaryContainerLight = Color(0xFF24137A)
    val SuccessLight = Color(0xFF22A86B)
    val InfoLight = Color(0xFF3E7BF5)
    // Darker than the first draft (#E5484D) so white button text reaches 4.5 : 1.
    val DangerLight = Color(0xFFD63A40)
    val WarningLight = Color(0xFFE59A1A)
    val BackgroundLight = Color(0xFFFFFFFF)
    val SurfaceContainerLight = Color(0xFFF7F6FC)
    val OutlineLight = Color(0xFFE5E2F0)
    val TextPrimaryLight = Color(0xFF1D1B2C)
    val TextSecondaryLight = Color(0xFF6B6880)
    val TextDisabledLight = Color(0xFFB3B0C2)

    // Dark
    val PrimaryDark = Color(0xFFA894FF)
    val OnPrimaryDark = Color(0xFF22106E)
    val PrimaryContainerDark = Color(0xFF3A2A8C)
    val OnPrimaryContainerDark = Color(0xFFE7E1FF)
    val SuccessDark = Color(0xFF4FD195)
    val InfoDark = Color(0xFF7FA8FF)
    val DangerDark = Color(0xFFFF6B70)
    val WarningDark = Color(0xFFFFC15C)
    val BackgroundDark = Color(0xFF121117)
    val SurfaceDark = Color(0xFF1B1A22)
    val SurfaceContainerDark = Color(0xFF24232D)
    val OutlineDark = Color(0xFF3A3846)
    val TextPrimaryDark = Color(0xFFECEAF4)
    val TextSecondaryDark = Color(0xFFA9A6B8)
    val TextDisabledDark = Color(0xFF5E5B6B)

    // Text on strong accent fills
    val OnAccentLight = Color(0xFFFFFFFF)
    val OnAccentDark = Color(0xFF14121C)
}

/** Colors that Material 3 has no role for. */
@Immutable
data class MeetlyExtendedColors(
    val success: Color,
    val onSuccess: Color,
    val info: Color,
    val onInfo: Color,
    val warning: Color,
    val onWarning: Color,
    val danger: Color,
    val onDanger: Color,
    val textSecondary: Color,
    val textDisabled: Color,
)

/** The meeting room is dark in both themes (DESIGN_SYSTEM.md §2, "Meeting room"). */
@Immutable
object MeetlyRoomColors {
    val background = Color(0xFF0F0E13)
    val tile = Color(0xFF24232B)
    val control = Color(0xFF2E2D36)
    val onControl = Color(0xFFFFFFFF)
    val label = Color(0x8C000000) // black at 55 %
    val activeSpeaker = MeetlyPalette.SuccessDark
    /** Icons that mean "off" on room surfaces (needs 3 : 1 on [control]). */
    val off = MeetlyPalette.DangerDark
    /** Leave button fill; white icon on it reaches 4.5 : 1. */
    val leave = MeetlyPalette.DangerLight
}

internal val LightColorScheme: ColorScheme = lightColorScheme(
    primary = MeetlyPalette.PrimaryLight,
    onPrimary = MeetlyPalette.OnPrimaryLight,
    primaryContainer = MeetlyPalette.PrimaryContainerLight,
    onPrimaryContainer = MeetlyPalette.OnPrimaryContainerLight,
    secondary = MeetlyPalette.SuccessLight,
    onSecondary = MeetlyPalette.OnAccentLight,
    tertiary = MeetlyPalette.InfoLight,
    onTertiary = MeetlyPalette.OnAccentLight,
    error = MeetlyPalette.DangerLight,
    onError = MeetlyPalette.OnAccentLight,
    background = MeetlyPalette.BackgroundLight,
    onBackground = MeetlyPalette.TextPrimaryLight,
    surface = MeetlyPalette.BackgroundLight,
    onSurface = MeetlyPalette.TextPrimaryLight,
    surfaceVariant = MeetlyPalette.SurfaceContainerLight,
    onSurfaceVariant = MeetlyPalette.TextSecondaryLight,
    surfaceContainerLowest = MeetlyPalette.BackgroundLight,
    surfaceContainerLow = MeetlyPalette.BackgroundLight,
    surfaceContainer = MeetlyPalette.SurfaceContainerLight,
    surfaceContainerHigh = MeetlyPalette.SurfaceContainerLight,
    surfaceContainerHighest = MeetlyPalette.PrimaryContainerLight,
    outline = MeetlyPalette.OutlineLight,
    outlineVariant = MeetlyPalette.OutlineLight,
)

internal val DarkColorScheme: ColorScheme = darkColorScheme(
    primary = MeetlyPalette.PrimaryDark,
    onPrimary = MeetlyPalette.OnPrimaryDark,
    primaryContainer = MeetlyPalette.PrimaryContainerDark,
    onPrimaryContainer = MeetlyPalette.OnPrimaryContainerDark,
    secondary = MeetlyPalette.SuccessDark,
    onSecondary = MeetlyPalette.OnAccentDark,
    tertiary = MeetlyPalette.InfoDark,
    onTertiary = MeetlyPalette.OnAccentDark,
    error = MeetlyPalette.DangerDark,
    onError = MeetlyPalette.OnAccentDark,
    background = MeetlyPalette.BackgroundDark,
    onBackground = MeetlyPalette.TextPrimaryDark,
    surface = MeetlyPalette.SurfaceDark,
    onSurface = MeetlyPalette.TextPrimaryDark,
    surfaceVariant = MeetlyPalette.SurfaceContainerDark,
    onSurfaceVariant = MeetlyPalette.TextSecondaryDark,
    surfaceContainerLowest = MeetlyPalette.BackgroundDark,
    surfaceContainerLow = MeetlyPalette.SurfaceDark,
    surfaceContainer = MeetlyPalette.SurfaceContainerDark,
    surfaceContainerHigh = MeetlyPalette.SurfaceContainerDark,
    surfaceContainerHighest = MeetlyPalette.PrimaryContainerDark,
    outline = MeetlyPalette.OutlineDark,
    outlineVariant = MeetlyPalette.OutlineDark,
)

internal val LightExtendedColors = MeetlyExtendedColors(
    success = MeetlyPalette.SuccessLight,
    onSuccess = MeetlyPalette.OnAccentLight,
    info = MeetlyPalette.InfoLight,
    onInfo = MeetlyPalette.OnAccentLight,
    warning = MeetlyPalette.WarningLight,
    onWarning = MeetlyPalette.TextPrimaryLight,
    danger = MeetlyPalette.DangerLight,
    onDanger = MeetlyPalette.OnAccentLight,
    textSecondary = MeetlyPalette.TextSecondaryLight,
    textDisabled = MeetlyPalette.TextDisabledLight,
)

internal val DarkExtendedColors = MeetlyExtendedColors(
    success = MeetlyPalette.SuccessDark,
    onSuccess = MeetlyPalette.OnAccentDark,
    info = MeetlyPalette.InfoDark,
    onInfo = MeetlyPalette.OnAccentDark,
    warning = MeetlyPalette.WarningDark,
    onWarning = MeetlyPalette.OnAccentDark,
    danger = MeetlyPalette.DangerDark,
    onDanger = MeetlyPalette.OnAccentDark,
    textSecondary = MeetlyPalette.TextSecondaryDark,
    textDisabled = MeetlyPalette.TextDisabledDark,
)
