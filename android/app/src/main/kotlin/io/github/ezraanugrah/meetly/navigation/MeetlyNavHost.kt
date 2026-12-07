package io.github.ezraanugrah.meetly.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.navigation.NavDestination
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import io.github.ezraanugrah.meetly.AppUiState
import io.github.ezraanugrah.meetly.core.designsystem.catalog.DesignCatalogScreen
import io.github.ezraanugrah.meetly.feature.auth.RegisterRoute
import io.github.ezraanugrah.meetly.feature.auth.SignInRoute
import io.github.ezraanugrah.meetly.feature.auth.WelcomeScreen
import io.github.ezraanugrah.meetly.feature.home.HomeRoute
import io.github.ezraanugrah.meetly.feature.meeting.JoinMeetingScreen
import io.github.ezraanugrah.meetly.feature.meeting.MeetingRoute
import io.github.ezraanugrah.meetly.feature.onboarding.OnboardingScreen
import io.github.ezraanugrah.meetly.feature.settings.ChangePasswordRoute
import io.github.ezraanugrah.meetly.feature.settings.ProfileRoute
import io.github.ezraanugrah.meetly.preview.AppearanceActions
import kotlinx.serialization.Serializable
import kotlin.reflect.KClass

@Serializable data object OnboardingDestination

@Serializable data object WelcomeDestination

@Serializable data object SignInDestination

@Serializable data object RegisterDestination

@Serializable data object HomeDestination

@Serializable data object JoinMeetingDestination

/** A meeting: [code] is the meeting ID's digits; null creates a new instant meeting. */
@Serializable data class MeetingDestination(val code: String? = null)

@Serializable data object ProfileDestination

@Serializable data object ChangePasswordDestination

@Serializable data object DesignCatalogDestination

/** Screens that need a signed-in account. Everything else is the signed-out area. */
private val signedInArea: List<KClass<*>> = listOf(
    HomeDestination::class,
    JoinMeetingDestination::class,
    MeetingDestination::class,
    ProfileDestination::class,
    ChangePasswordDestination::class,
    DesignCatalogDestination::class,
)

private fun NavDestination?.isSignedInArea(): Boolean = this != null && signedInArea.any { hasRoute(it) }

/** Replaces the whole back stack, so Back cannot return to the other area. */
private fun NavHostController.resetTo(destination: Any) = navigate(destination) {
    popUpTo(graph.id) { inclusive = true }
    launchSingleTop = true
}

/**
 * App navigation. Features never navigate to each other directly; they expose callbacks and
 * this graph connects them. The session decides the area: signing in opens Home, and any end
 * of the session (sign out, account deleted, refresh refused) returns to Welcome.
 */
@Composable
fun MeetlyNavHost(
    state: AppUiState.Ready,
    onOnboardingFinished: () -> Unit,
    appVersion: String,
    showDesignCatalog: Boolean,
) {
    val navController = rememberNavController()
    val start = remember {
        when {
            state.signedIn -> HomeDestination
            !state.onboardingSeen -> OnboardingDestination
            else -> WelcomeDestination
        }
    }
    LaunchedEffect(state.signedIn) {
        val inSignedInArea = navController.currentDestination.isSignedInArea()
        if (state.signedIn && !inSignedInArea) navController.resetTo(HomeDestination)
        if (!state.signedIn && inSignedInArea) navController.resetTo(WelcomeDestination)
    }

    NavHost(navController = navController, startDestination = start) {
        composable<OnboardingDestination> {
            OnboardingScreen(
                onFinished = {
                    onOnboardingFinished()
                    navController.resetTo(WelcomeDestination)
                },
            )
        }
        composable<WelcomeDestination> {
            WelcomeScreen(
                onSignIn = { navController.navigate(SignInDestination) },
                onRegister = { navController.navigate(RegisterDestination) },
            )
        }
        composable<SignInDestination> {
            SignInRoute(
                onBack = { navController.popBackStack() },
                onRegister = {
                    navController.navigate(RegisterDestination) { popUpTo(WelcomeDestination) }
                },
            )
        }
        composable<RegisterDestination> {
            RegisterRoute(
                onBack = { navController.popBackStack() },
                onSignIn = {
                    navController.navigate(SignInDestination) { popUpTo(WelcomeDestination) }
                },
            )
        }
        composable<HomeDestination> {
            HomeRoute(
                onOpenProfile = { navController.navigate(ProfileDestination) { launchSingleTop = true } },
                onNewMeeting = { navController.navigate(MeetingDestination(code = null)) { launchSingleTop = true } },
                onJoinMeeting = { navController.navigate(JoinMeetingDestination) { launchSingleTop = true } },
            )
        }
        composable<JoinMeetingDestination> {
            JoinMeetingScreen(
                onBack = { navController.popBackStack() },
                onContinue = { code ->
                    navController.navigate(MeetingDestination(code)) {
                        popUpTo(JoinMeetingDestination) { inclusive = true }
                    }
                },
            )
        }
        composable<MeetingDestination> {
            MeetingRoute(onClose = { navController.popBackStack(HomeDestination, inclusive = false) })
        }
        composable<ProfileDestination> {
            ProfileRoute(
                onBack = { navController.popBackStack() },
                onChangePassword = { navController.navigate(ChangePasswordDestination) },
                appVersion = appVersion,
                onOpenDesignCatalog = if (showDesignCatalog) ({ navController.navigate(DesignCatalogDestination) }) else null,
            )
        }
        composable<ChangePasswordDestination> {
            ChangePasswordRoute(
                onBack = { navController.popBackStack() },
                onDone = { navController.popBackStack() },
            )
        }
        if (showDesignCatalog) {
            composable<DesignCatalogDestination> {
                DesignCatalogScreen(onBack = { navController.popBackStack() }, actions = { AppearanceActions() })
            }
        }
    }
}
