package io.github.ezraanugrah.meetly.core.rtc

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import dagger.hilt.android.AndroidEntryPoint
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.domain.MeetingSession
import javax.inject.Inject

/**
 * Keeps a call alive while Meetly is in the background, with an ongoing notification that
 * returns to the meeting (FR-VIEW-04). The LiveKit SDK does not provide this service.
 *
 * Its types are the ones the person allowed: microphone and/or camera. Without either
 * permission there is nothing to keep running in the background, so it does not start.
 * Removing Meetly from the recent apps leaves the call.
 */
@AndroidEntryPoint
class CallService : Service() {
    @Inject lateinit var session: MeetingSession

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val types = serviceTypes(this)
        if (types == 0) {
            stopSelf()
            return START_NOT_STICKY
        }
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification(), types)
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        session.leave()
        stopSelf()
    }

    private fun notification(): Notification {
        val channel = NotificationChannelCompat.Builder(CHANNEL_ID, NotificationManagerCompat.IMPORTANCE_LOW)
            .setName(getString(R.string.rtc_channel_name))
            .build()
        NotificationManagerCompat.from(this).createNotificationChannel(channel)
        val open = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        val contentIntent = open?.let {
            PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(MeetlyIcons.VideocamFilled)
            .setContentTitle(getString(R.string.rtc_notification_title))
            .setContentText(getString(R.string.rtc_notification_text))
            .setContentIntent(contentIntent)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    companion object {
        private const val CHANNEL_ID = "meetly.call"
        private const val NOTIFICATION_ID = 1001

        fun start(context: Context) {
            if (serviceTypes(context) == 0) return
            ContextCompat.startForegroundService(context, Intent(context, CallService::class.java))
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, CallService::class.java))
        }

        /**
         * The service types the granted permissions allow. Android 14 refuses a camera or
         * microphone service without its permission. Older versions ignore the types
         * (`ServiceCompat` drops them), so the same constants are safe there.
         */
        @SuppressLint("InlinedApi")
        private fun serviceTypes(context: Context): Int {
            fun granted(permission: String) =
                ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
            var types = 0
            if (granted(Manifest.permission.RECORD_AUDIO)) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            if (granted(Manifest.permission.CAMERA)) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
            return types
        }
    }
}
