package io.github.ezraanugrah.meetly.navigation

import androidx.compose.runtime.Composable
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import io.github.ezraanugrah.meetly.core.designsystem.catalog.DesignCatalogScreen
import io.github.ezraanugrah.meetly.feature.auth.LoginScreen
import io.github.ezraanugrah.meetly.feature.home.HomeRoute
import io.github.ezraanugrah.meetly.feature.onboarding.OnboardingScreen
import io.github.ezraanugrah.meetly.preview.AppearanceActions
import io.github.ezraanugrah.meetly.preview.Phase1PreviewScreen
import kotlinx.serialization.Serializable

@Serializable data object PhasePreviewDestination

@Serializable data object OnboardingDestination

@Serializable data object LoginDestination

@Serializable data object HomeDestination

@Serializable data object DesignCatalogDestination

/**
 * App navigation. Features never navigate to each other directly; they expose callbacks and
 * this graph connects them. Debug builds open on the Phase 1 preview list.
 */
@Composable
fun MeetlyNavHost(showPhasePreview: Boolean) {
    val navController = rememberNavController()
    NavHost(
        navController = navController,
        startDestination = if (showPhasePreview) PhasePreviewDestination else OnboardingDestination,
    ) {
        composable<PhasePreviewDestination> {
            Phase1PreviewScreen(
                onOpenOnboarding = { navController.navigate(OnboardingDestination) },
                onOpenLogin = { navController.navigate(LoginDestination) },
                onOpenHome = { navController.navigate(HomeDestination) },
                onOpenCatalog = { navController.navigate(DesignCatalogDestination) },
            )
        }
        composable<OnboardingDestination> {
            OnboardingScreen(onFinished = { navController.navigate(LoginDestination) })
        }
        composable<LoginDestination> {
            LoginScreen(onBack = if (navController.previousBackStackEntry != null) ({ navController.popBackStack() }) else null)
        }
        composable<HomeDestination> {
            HomeRoute()
        }
        composable<DesignCatalogDestination> {
            DesignCatalogScreen(onBack = { navController.popBackStack() }, actions = { AppearanceActions() })
        }
    }
}
