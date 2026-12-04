package io.github.ezraanugrah.meetly.feature.onboarding

import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetingIllustration
import io.github.ezraanugrah.meetly.core.designsystem.component.LanguageToggle
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButton
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyButtonStyle
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyLogo
import io.github.ezraanugrah.meetly.core.designsystem.component.PagerIndicator
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import kotlinx.coroutines.launch

private data class OnboardingPage(@StringRes val title: Int, @StringRes val body: Int)

private val pages = listOf(
    OnboardingPage(R.string.onboarding_page1_title, R.string.onboarding_page1_body),
    OnboardingPage(R.string.onboarding_page2_title, R.string.onboarding_page2_body),
    OnboardingPage(R.string.onboarding_page3_title, R.string.onboarding_page3_body),
)

/** First screen after the system splash: logo, tagline, illustration and three short pages. */
@Composable
fun OnboardingScreen(onFinished: () -> Unit, modifier: Modifier = Modifier) {
    val pagerState = rememberPagerState(pageCount = { pages.size })
    val scope = rememberCoroutineScope()
    val isLast = pagerState.currentPage == pages.lastIndex

    Surface(modifier = modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            modifier = Modifier
                .safeDrawingPadding()
                .padding(horizontal = MeetlyTheme.spacing.screen, vertical = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Row(
                Modifier.fillMaxWidth().height(48.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                LanguageToggle()
                if (!isLast) {
                    MeetlyButton(stringResource(R.string.onboarding_skip), onClick = onFinished, style = MeetlyButtonStyle.Text)
                }
            }
            MeetlyLogo(size = 72.dp)
            Spacer(Modifier.height(12.dp))
            Text(stringResource(R.string.onboarding_app_name), style = MaterialTheme.typography.displaySmall)
            Text(
                stringResource(R.string.onboarding_tagline),
                style = MaterialTheme.typography.bodyLarge,
                color = MeetlyTheme.colors.textSecondary,
            )
            Spacer(Modifier.height(24.dp))
            MeetingIllustration(Modifier.fillMaxWidth(0.8f).weight(1f, fill = false))
            Spacer(Modifier.height(24.dp))
            HorizontalPager(state = pagerState, modifier = Modifier.fillMaxWidth()) { index ->
                val page = pages[index]
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        stringResource(page.title),
                        style = MaterialTheme.typography.headlineSmall,
                        textAlign = TextAlign.Center,
                    )
                    Text(
                        stringResource(page.body),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MeetlyTheme.colors.textSecondary,
                        textAlign = TextAlign.Center,
                    )
                }
            }
            Spacer(Modifier.height(20.dp))
            Spacer(Modifier.weight(1f))
            PagerIndicator(pageCount = pages.size, currentPage = pagerState.currentPage)
            Spacer(Modifier.height(24.dp))
            MeetlyButton(
                text = stringResource(if (isLast) R.string.onboarding_get_started else R.string.onboarding_next),
                onClick = {
                    if (isLast) onFinished() else scope.launch { pagerState.animateScrollToPage(pagerState.currentPage + 1) }
                },
                style = MeetlyButtonStyle.PrimaryPill,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Preview
@Composable
private fun OnboardingPreview() {
    MeetlyTheme { OnboardingScreen(onFinished = {}) }
}
