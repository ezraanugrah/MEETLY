package io.github.ezraanugrah.meetly.core.rtc

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import io.github.ezraanugrah.meetly.core.domain.VideoHandle
import io.livekit.android.renderer.TextureViewRenderer
import livekit.org.webrtc.RendererCommon.ScalingType

/**
 * Shows a participant's [video]. A remote track only receives video while this view is on
 * screen and at the size it is drawn (adaptive stream, FR-VIEW-01): the SDK watches the view.
 * [fill] crops to the tile; otherwise the whole picture is shown (screen shares, speaker view).
 * A handle from a test double shows nothing.
 */
@Composable
fun ParticipantVideo(video: VideoHandle, modifier: Modifier = Modifier, fill: Boolean = true) {
    val live = video as? LiveKitVideo ?: return
    key(live.track) {
        var renderer by remember { mutableStateOf<TextureViewRenderer?>(null) }
        AndroidView(
            factory = { context ->
                TextureViewRenderer(context).also {
                    live.room.initVideoRenderer(it)
                    renderer = it
                }
            },
            update = {
                it.setMirror(live.mirror)
                it.setScalingType(if (fill) ScalingType.SCALE_ASPECT_FILL else ScalingType.SCALE_ASPECT_FIT)
            },
            onRelease = { it.release() },
            modifier = modifier,
        )
        DisposableEffect(renderer) {
            val view = renderer
            if (view != null) live.track.addRenderer(view)
            onDispose { if (view != null) live.track.removeRenderer(view) }
        }
    }
}
