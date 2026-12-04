package io.github.ezraanugrah.meetly.feature.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.ezraanugrah.meetly.core.designsystem.component.ActionTile
import io.github.ezraanugrah.meetly.core.designsystem.component.Avatar
import io.github.ezraanugrah.meetly.core.designsystem.component.LanguageToggle
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetingCard
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyAccent
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyNavItem
import io.github.ezraanugrah.meetly.core.designsystem.component.MeetlyNavigationBar
import io.github.ezraanugrah.meetly.core.designsystem.component.MockUiBanner
import io.github.ezraanugrah.meetly.core.designsystem.component.SectionHeader
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import kotlinx.coroutines.launch
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import io.github.ezraanugrah.meetly.core.designsystem.R as DesignR

@Composable
fun HomeRoute(modifier: Modifier = Modifier, viewModel: HomeViewModel = hiltViewModel()) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    HomeScreen(state = state, modifier = modifier)
}

/** Dashboard (reference screen 3). 🎭 Mock UI in Phase 1: actions show "not available yet". */
@Composable
fun HomeScreen(state: HomeUiState, modifier: Modifier = Modifier) {
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val notAvailable = stringResource(DesignR.string.ds_preview_not_available)
    val showNotAvailable: () -> Unit = {
        scope.launch {
            snackbar.currentSnackbarData?.dismiss()
            snackbar.showSnackbar(notAvailable)
        }
    }
    // The configuration follows the in-app language choice (AppCompat per-app locales).
    val locale: Locale = LocalConfiguration.current.locales[0]

    Scaffold(
        modifier = modifier.fillMaxSize(),
        snackbarHost = { SnackbarHost(snackbar) },
        bottomBar = {
            MeetlyNavigationBar(
                items = listOf(
                    MeetlyNavItem(stringResource(R.string.home_nav_home), MeetlyIcons.Home, MeetlyIcons.HomeFilled),
                    MeetlyNavItem(stringResource(R.string.home_nav_meetings), MeetlyIcons.Videocam, MeetlyIcons.VideocamFilled),
                    MeetlyNavItem(stringResource(R.string.home_nav_profile), MeetlyIcons.Person, MeetlyIcons.PersonFilled),
                ),
                selectedIndex = 0,
                onSelect = { index -> if (index != 0) showNotAvailable() },
            )
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(horizontal = MeetlyTheme.spacing.screen, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (state.isSampleData) item { MockUiBanner() }
            item { Greeting(state) }
            item { ActionGrid(onAction = showNotAvailable) }
            item {
                SectionHeader(
                    title = stringResource(R.string.home_upcoming),
                    actionLabel = stringResource(R.string.home_see_all),
                    onAction = showNotAvailable,
                )
            }
            items(state.upcoming, key = { it.id }) { meeting ->
                MeetingCard(
                    title = meeting.title,
                    timeText = timeRange(meeting, state, locale),
                    subtitle = stringResource(R.string.home_meeting_id, meeting.code.formatted),
                    onJoin = showNotAvailable,
                )
            }
        }
    }
}

@Composable
private fun Greeting(state: HomeUiState) {
    val greeting = when (state.period) {
        DayPeriod.Morning -> R.string.home_greeting_morning
        DayPeriod.Midday -> R.string.home_greeting_midday
        DayPeriod.Afternoon -> R.string.home_greeting_afternoon
        DayPeriod.Evening -> R.string.home_greeting_evening
    }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(
                stringResource(greeting, state.firstName),
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                stringResource(R.string.home_subtitle),
                style = MaterialTheme.typography.bodySmall,
                color = MeetlyTheme.colors.textSecondary,
            )
        }
        Spacer(Modifier.width(12.dp))
        LanguageToggle()
        Spacer(Modifier.width(8.dp))
        Avatar(name = state.firstName, size = 44.dp)
    }
}

@Composable
private fun ActionGrid(onAction: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            ActionTile(
                title = stringResource(R.string.home_new_meeting),
                subtitle = stringResource(R.string.home_new_meeting_sub),
                icon = MeetlyIcons.VideocamFilled,
                accent = MeetlyAccent.Primary,
                onClick = onAction,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            )
            ActionTile(
                title = stringResource(R.string.home_join_meeting),
                subtitle = stringResource(R.string.home_join_meeting_sub),
                icon = MeetlyIcons.Add,
                accent = MeetlyAccent.Success,
                onClick = onAction,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            )
        }
        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            ActionTile(
                title = stringResource(R.string.home_schedule),
                subtitle = stringResource(R.string.home_schedule_sub),
                icon = MeetlyIcons.CalendarMonth,
                accent = MeetlyAccent.Info,
                onClick = onAction,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            )
            ActionTile(
                title = stringResource(R.string.home_history),
                subtitle = stringResource(R.string.home_history_sub),
                icon = MeetlyIcons.History,
                accent = MeetlyAccent.Primary,
                onClick = onAction,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            )
        }
    }
}

/** "Today · 10:00 – 11:00" / "Hari ini · 10.00 – 11.00", in the app's language. */
@Composable
private fun timeRange(meeting: UpcomingMeeting, state: HomeUiState, locale: Locale): String {
    val date = meeting.start.toLocalDate()
    val day = when (date) {
        state.today -> stringResource(R.string.home_today)
        state.today.plusDays(1) -> stringResource(R.string.home_tomorrow)
        else -> DateTimeFormatter.ofPattern("EEE, d MMM", locale).format(meeting.start)
    }
    val time = DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT).withLocale(locale)
    return stringResource(R.string.home_time_range, day, time.format(meeting.start), time.format(meeting.end))
}

@Preview
@Composable
private fun HomePreview() {
    MeetlyTheme { HomeScreen(sampleHomeStateForPreview()) }
}
