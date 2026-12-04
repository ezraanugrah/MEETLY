package io.github.ezraanugrah.meetly

import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import dagger.hilt.android.AndroidEntryPoint
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import io.github.ezraanugrah.meetly.navigation.MeetlyNavHost

/**
 * The only activity. AppCompat provides per-app language and light/dark switching on every
 * supported Android version; the UI itself is Compose.
 */
@AndroidEntryPoint
class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContent {
            MeetlyTheme {
                MeetlyNavHost(showPhasePreview = BuildConfig.DEBUG)
            }
        }
    }
}
