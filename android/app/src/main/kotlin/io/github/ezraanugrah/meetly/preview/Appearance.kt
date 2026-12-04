package io.github.ezraanugrah.meetly.preview

import androidx.appcompat.app.AppCompatDelegate
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.RowScope
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.core.os.LocaleListCompat
import io.github.ezraanugrah.meetly.R
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons

/**
 * Theme and language switching through AppCompat, which recreates the activity and remembers
 * the language. Phase 6 moves these choices into Settings and saves the theme.
 */
enum class ThemeChoice { System, Light, Dark }

enum class LanguageChoice { System, English, Indonesian }

fun currentThemeChoice(): ThemeChoice = when (AppCompatDelegate.getDefaultNightMode()) {
    AppCompatDelegate.MODE_NIGHT_NO -> ThemeChoice.Light
    AppCompatDelegate.MODE_NIGHT_YES -> ThemeChoice.Dark
    else -> ThemeChoice.System
}

fun applyTheme(choice: ThemeChoice) {
    AppCompatDelegate.setDefaultNightMode(
        when (choice) {
            ThemeChoice.System -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
            ThemeChoice.Light -> AppCompatDelegate.MODE_NIGHT_NO
            ThemeChoice.Dark -> AppCompatDelegate.MODE_NIGHT_YES
        },
    )
}

fun currentLanguageChoice(): LanguageChoice {
    val tags = AppCompatDelegate.getApplicationLocales().toLanguageTags()
    return when {
        tags.isEmpty() -> LanguageChoice.System
        tags.startsWith("en") -> LanguageChoice.English
        else -> LanguageChoice.Indonesian
    }
}

fun applyLanguage(choice: LanguageChoice) {
    AppCompatDelegate.setApplicationLocales(
        when (choice) {
            LanguageChoice.System -> LocaleListCompat.getEmptyLocaleList()
            LanguageChoice.English -> LocaleListCompat.forLanguageTags("en")
            // BCP 47 "id"; Android maps it to the values-in/ resources.
            LanguageChoice.Indonesian -> LocaleListCompat.forLanguageTags("id")
        },
    )
}

/** Top-bar buttons for the Design Catalog: flip light/dark and English/Indonesian. */
@Composable
fun RowScope.AppearanceActions() {
    val dark = isSystemInDarkTheme()
    IconButton(onClick = { applyTheme(if (dark) ThemeChoice.Light else ThemeChoice.Dark) }) {
        Icon(
            painterResource(if (dark) MeetlyIcons.LightMode else MeetlyIcons.DarkMode),
            contentDescription = stringResource(R.string.catalog_toggle_theme),
        )
    }
    val language = LocalConfiguration.current.locales[0]?.language
    val indonesian = language == "in" || language == "id"
    IconButton(onClick = { applyLanguage(if (indonesian) LanguageChoice.English else LanguageChoice.Indonesian) }) {
        Icon(painterResource(MeetlyIcons.Translate), contentDescription = stringResource(R.string.catalog_toggle_language))
    }
}
