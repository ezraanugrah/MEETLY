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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.semantics.contentDescription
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
import io.github.ezraanugrah.meetly.core.designsystem.component.EmptyState
import io.github.ezraanugrah.meetly.core.designsystem.component.SectionHeader
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import kotlinx.coroutines.launch
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

@Composable
fun HomeRoute(
    onOpenProfile: () -> Unit,
    onNewMeeting: () -> Unit,
    onJoinMeeting: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: HomeViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    HomeScreen(
        state = state,
        onOpenProfile = onOpenProfile,
        onNewMeeting = onNewMeeting,
        onJoinMeeting = onJoinMeeting,
        modifier = modifier,
    )
}

/**
 * Dashboard (reference screen 3) for the signed-in user. New Meeting and Join Meeting start
 * real calls (Phase 4); scheduling, history and the meetings list come later and say so
 * instead of pretending.
 */
@Composable
fun HomeScreen(
    state: HomeUiState,
    onOpenProfile: () -> Unit,
    onNewMeeting: () -> Unit,
    onJoinMeeting: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val meetingsLater = stringResource(R.string.home_meetings_coming_soon)
    val showNotAvailable: () -> Unit = {
        scope.launch {
            snackbar.currentSnackbarData?.dismiss()
            snackbar.showSnackbar(meetingsLater)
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
                onSelect = { index ->
                    when (index) {
                        1 -> showNotAvailable()
                        2 -> onOpenProfile()
                    }
                },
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
            item { Greeting(state, onOpenProfile) }
            item { ActionGrid(onNewMeeting = onNewMeeting, onJoinMeeting = onJoinMeeting, onLater = showNotAvailable) }
            item {
                SectionHeader(
                    title = stringResource(R.string.home_upcoming),
                    actionLabel = stringResource(R.string.home_see_all),
                    onAction = showNotAvailable,
                )
            }
            if (state.upcoming.isEmpty()) {
                item {
                    EmptyState(
                        icon = MeetlyIcons.CalendarMonth,
                        title = stringResource(R.string.home_no_meetings_title),
                        body = stringResource(R.string.home_no_meetings_body),
                    )
                }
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
private fun Greeting(state: HomeUiState, onOpenProfile: () -> Unit) {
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
        Spacer(Modifier.width(4.dp))
        val openProfile = stringResource(R.string.home_open_profile)
        IconButton(onClick = onOpenProfile, modifier = Modifier.size(52.dp).semantics { contentDescription = openProfile }) {
            Avatar(name = state.displayName, size = 44.dp)
        }
    }
}

@Composable
private fun ActionGrid(onNewMeeting: () -> Unit, onJoinMeeting: () -> Unit, onLater: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            ActionTile(
                title = stringResource(R.string.home_new_meeting),
                subtitle = stringResource(R.string.home_new_meeting_sub),
                icon = MeetlyIcons.VideocamFilled,
                accent = MeetlyAccent.Primary,
                onClick = onNewMeeting,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            )
            ActionTile(
                title = stringResource(R.string.home_join_meeting),
                subtitle = stringResource(R.string.home_join_meeting_sub),
                icon = MeetlyIcons.Add,
                accent = MeetlyAccent.Success,
                onClick = onJoinMeeting,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            )
        }
        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            ActionTile(
                title = stringResource(R.string.home_schedule),
                subtitle = stringResource(R.string.home_schedule_sub),
                icon = MeetlyIcons.CalendarMonth,
                accent = MeetlyAccent.Info,
                onClick = onLater,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            )
            ActionTile(
                title = stringResource(R.string.home_history),
                subtitle = stringResource(R.string.home_history_sub),
                icon = MeetlyIcons.History,
                accent = MeetlyAccent.Primary,
                onClick = onLater,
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
    MeetlyTheme { HomeScreen(previewHomeState(), onOpenProfile = {}, onNewMeeting = {}, onJoinMeeting = {}) }
}
