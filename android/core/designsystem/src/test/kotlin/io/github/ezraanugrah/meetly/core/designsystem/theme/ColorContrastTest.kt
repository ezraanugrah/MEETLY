package io.github.ezraanugrah.meetly.core.designsystem.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import io.github.ezraanugrah.meetly.core.designsystem.component.avatarTones
import org.junit.Assert.assertTrue
import org.junit.Test

/** WCAG 2.1 AA: text needs 4.5 : 1, icons and borders that carry meaning need 3 : 1 (DESIGN_SYSTEM.md §9). */
class ColorContrastTest {

    private fun ratio(a: Color, b: Color): Double {
        val la = a.luminance() + 0.05
        val lb = b.luminance() + 0.05
        return maxOf(la, lb) / minOf(la, lb)
    }

    private fun assertContrast(name: String, foreground: Color, background: Color, minimum: Double) {
        val actual = ratio(foreground, background)
        assertTrue("$name: %.2f : 1 is below %.1f : 1".format(actual, minimum), actual >= minimum)
    }

    private data class Theme(val name: String, val scheme: androidx.compose.material3.ColorScheme, val extended: MeetlyExtendedColors)

    private val themes = listOf(
        Theme("light", LightColorScheme, LightExtendedColors),
        Theme("dark", DarkColorScheme, DarkExtendedColors),
    )

    @Test
    fun `text pairs reach 4_5 to 1 in both themes`() {
        themes.forEach { (name, s, x) ->
            listOf(
                "onPrimary on primary" to (s.onPrimary to s.primary),
                "text on background" to (s.onBackground to s.background),
                "text on surface" to (s.onSurface to s.surface),
                "secondary text on background" to (x.textSecondary to s.background),
                "secondary text on surface container" to (x.textSecondary to s.surfaceVariant),
                "onPrimaryContainer on primaryContainer" to (s.onPrimaryContainer to s.primaryContainer),
                "primary (links, labels) on background" to (s.primary to s.background),
                "primary on surface container" to (s.primary to s.surfaceVariant),
                "onPrimary on primary (selected tab)" to (s.onPrimary to s.primary),
                "onDanger on danger (danger button)" to (x.onDanger to x.danger),
                "danger text on background" to (x.danger to s.background),
                "onWarning on warning (banners)" to (x.onWarning to x.warning),
            ).forEach { (pair, colors) -> assertContrast("$name: $pair", colors.first, colors.second, 4.5) }
        }
    }

    @Test
    fun `icon pairs reach 3 to 1 in both themes`() {
        themes.forEach { (name, s, x) ->
            listOf(
                "onSuccess on success tile" to (x.onSuccess to x.success),
                "onInfo on info tile" to (x.onInfo to x.info),
                "success on background" to (x.success to s.background),
                "info on background" to (x.info to s.background),
                "danger icon on background" to (x.danger to s.background),
            ).forEach { (pair, colors) -> assertContrast("$name: $pair", colors.first, colors.second, 3.0) }
        }
    }

    @Test
    fun `meeting room colors are readable`() {
        val room = MeetlyRoomColors
        assertContrast("control icon", room.onControl, room.control, 4.5)
        assertContrast("off icon on control", room.off, room.control, 3.0)
        assertContrast("white icon on leave", Color.White, room.leave, 4.5)
        assertContrast("leave on room background", room.leave, room.background, 3.0)
        assertContrast("active speaker border on tile", room.activeSpeaker, room.tile, 3.0)
        assertContrast("label text on room background", room.onControl, room.background, 4.5)
    }

    @Test
    fun `avatar initials are readable`() {
        avatarTones.forEachIndexed { index, tone -> assertContrast("avatar tone $index", tone.content, tone.background, 4.5) }
    }
}
