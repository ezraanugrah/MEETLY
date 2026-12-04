package io.github.ezraanugrah.meetly.preview

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.github.ezraanugrah.meetly.BuildConfig
import io.github.ezraanugrah.meetly.R
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyLogo
import io.github.ezraanugrah.meetly.core.designsystem.component.OptionCard
import io.github.ezraanugrah.meetly.core.designsystem.component.SegmentedTabs
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme

/**
 * Debug-only start screen for Phase 1: lists what exists, says honestly what works and what is
 * mock UI, and switches theme and language for checking every screen.
 */
@Composable
fun Phase1PreviewScreen(
    onOpenOnboarding: () -> Unit,
    onOpenLogin: () -> Unit,
    onOpenHome: () -> Unit,
    onOpenCatalog: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(modifier = modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            modifier = Modifier
                .safeDrawingPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = MeetlyTheme.spacing.screen, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                MeetlyLogo(size = 48.dp)
                Spacer(Modifier.width(12.dp))
                Column {
                    Text(
                        stringResource(R.string.preview_title),
                        style = MaterialTheme.typography.titleLarge,
                        modifier = Modifier.semantics { heading() },
                    )
                    Text(
                        stringResource(R.string.preview_version, BuildConfig.VERSION_NAME),
                        style = MaterialTheme.typography.bodySmall,
                        color = MeetlyTheme.colors.textSecondary,
                    )
                }
            }
            Text(
                stringResource(R.string.preview_intro),
                style = MaterialTheme.typography.bodyMedium,
                color = MeetlyTheme.colors.textSecondary,
            )

            SectionTitle(R.string.preview_screens)
            OptionCard(
                title = stringResource(R.string.preview_onboarding),
                subtitle = stringResource(R.string.preview_onboarding_status),
                icon = MeetlyIcons.Info,
                onClick = onOpenOnboarding,
            )
            OptionCard(
                title = stringResource(R.string.preview_login),
                subtitle = stringResource(R.string.preview_login_status),
                icon = MeetlyIcons.Lock,
                onClick = onOpenLogin,
            )
            OptionCard(
                title = stringResource(R.string.preview_home),
                subtitle = stringResource(R.string.preview_home_status),
                icon = MeetlyIcons.Home,
                onClick = onOpenHome,
            )
            OptionCard(
                title = stringResource(R.string.preview_catalog),
                subtitle = stringResource(R.string.preview_catalog_status),
                icon = MeetlyIcons.Palette,
                onClick = onOpenCatalog,
            )

            SectionTitle(R.string.preview_appearance)
            Text(stringResource(R.string.preview_theme), style = MaterialTheme.typography.labelMedium)
            SegmentedTabs(
                options = listOf(
                    stringResource(R.string.preview_theme_system),
                    stringResource(R.string.preview_theme_light),
                    stringResource(R.string.preview_theme_dark),
                ),
                selectedIndex = currentThemeChoice().ordinal,
                onSelect = { applyTheme(ThemeChoice.entries[it]) },
            )
            Text(stringResource(R.string.preview_language), style = MaterialTheme.typography.labelMedium)
            SegmentedTabs(
                options = listOf(
                    stringResource(R.string.preview_language_system),
                    stringResource(R.string.preview_language_en),
                    stringResource(R.string.preview_language_id),
                ),
                selectedIndex = currentLanguageChoice().ordinal,
                onSelect = { applyLanguage(LanguageChoice.entries[it]) },
            )
            Spacer(Modifier.height(16.dp))
        }
    }
}

@Composable
private fun SectionTitle(title: Int) {
    Spacer(Modifier.height(8.dp))
    Text(
        stringResource(title),
        style = MaterialTheme.typography.titleMedium,
        color = MaterialTheme.colorScheme.primary,
        modifier = Modifier.semantics { heading() },
    )
}
