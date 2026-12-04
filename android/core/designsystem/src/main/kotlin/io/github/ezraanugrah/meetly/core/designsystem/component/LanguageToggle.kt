package io.github.ezraanugrah.meetly.core.designsystem.component

import androidx.appcompat.app.AppCompatDelegate
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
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
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.os.LocaleListCompat
import io.github.ezraanugrah.meetly.core.designsystem.R
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import java.util.Locale

/** The languages the app ships: English (`values/`) and Indonesian (`values-in/`). */
enum class AppLanguage(val tag: String, val code: String) {
    English("en", "EN"),
    Indonesian("id", "ID"),
    ;

    val other: AppLanguage get() = if (this == English) Indonesian else English

    companion object {
        /** Android reports Indonesian as the legacy code "in" on many versions, "id" on others. */
        fun of(locale: Locale?): AppLanguage = when (locale?.language) {
            "in", "id" -> Indonesian
            else -> English
        }
    }
}

/**
 * Switches the whole app to [language]. AppCompat recreates the screen and remembers the
 * choice across restarts (per-app language, also shown in the phone's Settings on Android 13+).
 * Until the user picks one, the app follows the phone's language.
 */
fun switchAppLanguage(language: AppLanguage) {
    AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags(language.tag))
}

/** Language button for screen headers: shows the current language and switches to the other. */
@Composable
fun LanguageToggle(modifier: Modifier = Modifier) {
    val current = AppLanguage.of(LocalConfiguration.current.locales[0])
    LanguageToggle(current = current, onClick = { switchAppLanguage(current.other) }, modifier = modifier)
}

/** Pill with the translate icon and the current language code ("EN" or "ID"). */
@Composable
fun LanguageToggle(current: AppLanguage, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val description = stringResource(
        if (current == AppLanguage.English) R.string.ds_language_toggle_to_id else R.string.ds_language_toggle_to_en,
    )
    Surface(
        onClick = onClick,
        modifier = modifier.clearAndSetSemantics {
            contentDescription = description
            role = Role.Button
        },
        shape = CircleShape,
        color = MaterialTheme.colorScheme.surfaceVariant,
        contentColor = MeetlyTheme.colors.textSecondary,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
    ) {
        Row(
            modifier = Modifier.padding(start = 10.dp, end = 14.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(painterResource(MeetlyIcons.Translate), contentDescription = null, modifier = Modifier.size(22.dp))
            Text(current.code, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
        }
    }
}
