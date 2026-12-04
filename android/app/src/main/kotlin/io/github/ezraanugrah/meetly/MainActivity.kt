package io.github.ezraanugrah.meetly

import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.runtime.getValue
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dagger.hilt.android.AndroidEntryPoint
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import io.github.ezraanugrah.meetly.navigation.MeetlyNavHost

/**
 * The only activity. AppCompat provides per-app language and light/dark switching on every
 * supported Android version; the UI itself is Compose.
 */
@AndroidEntryPoint
class MainActivity : AppCompatActivity() {
    private val appViewModel: AppViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        // The splash stays until the stored session is read, so nobody sees the wrong screen flash.
        installSplashScreen().setKeepOnScreenCondition { appViewModel.uiState.value == AppUiState.Loading }
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContent {
            MeetlyTheme {
                val state by appViewModel.uiState.collectAsStateWithLifecycle()
                val ready = state as? AppUiState.Ready ?: return@MeetlyTheme
                MeetlyNavHost(
                    state = ready,
                    onOnboardingFinished = appViewModel::onboardingFinished,
                    appVersion = BuildConfig.VERSION_NAME,
                    showDesignCatalog = BuildConfig.DEBUG,
                )
            }
        }
    }
}
