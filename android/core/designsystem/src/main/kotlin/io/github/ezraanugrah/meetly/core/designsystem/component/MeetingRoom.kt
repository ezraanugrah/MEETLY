package io.github.ezraanugrah.meetly.core.designsystem.component

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import io.github.ezraanugrah.meetly.core.designsystem.R
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyRadius
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyRoomColors
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme
import kotlin.math.ceil
import kotlin.math.roundToInt

/**
 * A participant in the meeting room (Design System §5). [video] draws the camera picture
 * (the LiveKit renderer, supplied by the caller); without it the avatar is shown. Speaking
 * draws the green border, fading in over 150 ms (§8).
 */
@Composable
fun VideoTile(
    name: String,
    microphoneOn: Boolean,
    speaking: Boolean,
    modifier: Modifier = Modifier,
    role: MeetlyRole? = null,
    avatarSize: Dp = 72.dp,
    showLabel: Boolean = true,
    video: (@Composable () -> Unit)? = null,
) {
    val shape = RoundedCornerShape(MeetlyRadius.md)
    val border by animateColorAsState(
        targetValue = if (speaking) MeetlyRoomColors.activeSpeaker else Color.Transparent,
        animationSpec = tween(150),
        label = "speaker border",
    )
    val micOff = stringResource(R.string.ds_mic_off)
    val description = if (microphoneOn) name else "$name, $micOff"
    Box(
        modifier = modifier
            .clip(shape)
            .background(MeetlyRoomColors.tile)
            .border(2.dp, border, shape)
            .clearAndSetSemantics { contentDescription = description },
    ) {
        if (video != null) {
            Box(Modifier.fillMaxSize()) { video() }
        } else {
            Avatar(name = name, size = avatarSize, modifier = Modifier.align(Alignment.Center))
        }
        if (showLabel) {
            Row(
                modifier = Modifier
                    .align(Alignment.BottomStart)
                    .padding(8.dp)
                    .clip(RoundedCornerShape(MeetlyRadius.xs))
                    .background(MeetlyRoomColors.label)
                    .padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                if (!microphoneOn) {
                    Icon(
                        painterResource(MeetlyIcons.MicOffFilled),
                        contentDescription = null,
                        tint = MeetlyRoomColors.off,
                        modifier = Modifier.size(16.dp),
                    )
                }
                Text(
                    text = name,
                    color = Color.White,
                    style = MaterialTheme.typography.labelMedium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (role != null) RoleBadge(role)
            }
        }
    }
}

/** Columns and rows of the gallery for [count] tiles on one page (§7 layout rules). */
fun videoGridShape(count: Int, landscape: Boolean): Pair<Int, Int> {
    val tiles = count.coerceIn(1, MAX_TILES_PER_PAGE)
    val columns = when {
        tiles == 1 -> 1
        landscape -> if (tiles <= 4) 2 else 3
        tiles == 2 -> 1
        else -> 2
    }
    return columns to ceil(tiles / columns.toFloat()).toInt()
}

/** The gallery shows at most this many tiles per page; 7–10 people are paged. */
const val MAX_TILES_PER_PAGE = 6

/**
 * One gallery page: 1 tile full screen, 2 stacked, 3–4 in 2×2, 5–6 in 2×3; 3 or 2 columns
 * when wider than tall. [tile] draws tile number `index` with the modifier it is given.
 */
@Composable
fun VideoGrid(
    count: Int,
    modifier: Modifier = Modifier,
    spacing: Dp = 8.dp,
    tile: @Composable (index: Int, modifier: Modifier) -> Unit,
) {
    BoxWithConstraints(modifier) {
        val (columns, rows) = videoGridShape(count, landscape = maxWidth > maxHeight)
        Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(spacing)) {
            for (row in 0 until rows) {
                Row(
                    Modifier.fillMaxWidth().weight(1f),
                    horizontalArrangement = Arrangement.spacedBy(spacing, Alignment.CenterHorizontally),
                ) {
                    for (column in 0 until columns) {
                        val index = row * columns + column
                        if (index < count) {
                            tile(index, Modifier.weight(1f).fillMaxSize())
                        } else if (count > columns) {
                            // Keeps the last tile of an odd row at the grid's width.
                            Spacer(Modifier.weight(1f))
                        }
                    }
                }
            }
        }
    }
}

/**
 * Speaker view: [main] fills the space; [selfView] floats in the bottom-right corner and can
 * be dragged anywhere inside (§7).
 */
@Composable
fun SpeakerLayout(
    main: @Composable (Modifier) -> Unit,
    modifier: Modifier = Modifier,
    selfView: (@Composable (Modifier) -> Unit)? = null,
) {
    BoxWithConstraints(modifier) {
        main(Modifier.fillMaxSize())
        if (selfView != null) {
            val density = LocalDensity.current
            val width = 96.dp
            val height = 128.dp
            val margin = 12.dp
            val maxX = with(density) { (maxWidth - width - margin * 2).toPx().coerceAtLeast(0f) }
            val maxY = with(density) { (maxHeight - height - margin * 2).toPx().coerceAtLeast(0f) }
            var offset by remember { mutableStateOf(Offset(Float.NaN, Float.NaN)) }
            val current = if (offset.x.isNaN()) Offset(maxX, maxY) else offset
            selfView(
                Modifier
                    .padding(margin)
                    .offset { IntOffset(current.x.roundToInt(), current.y.roundToInt()) }
                    .size(width, height)
                    .pointerInput(maxX, maxY) {
                        detectDragGestures { change, drag ->
                            change.consume()
                            val start = if (offset.x.isNaN()) Offset(maxX, maxY) else offset
                            offset = Offset(
                                (start.x + drag.x).coerceIn(0f, maxX),
                                (start.y + drag.y).coerceIn(0f, maxY),
                            )
                        }
                    },
            )
        }
    }
}

/** The meeting room's top bar: title, a status line (time · people) and actions on the right. */
@Composable
fun MeetingTopBar(
    title: String,
    status: String,
    modifier: Modifier = Modifier,
    actions: @Composable RowScope.() -> Unit = {},
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = MeetlyRoomColors.onControl,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                text = status,
                style = MaterialTheme.typography.bodySmall,
                color = MeetlyRoomColors.onControl.copy(alpha = 0.72f),
                maxLines = 1,
            )
        }
        Spacer(Modifier.width(8.dp))
        actions()
    }
}

@Preview
@Composable
private fun VideoGridPreview() {
    MeetlyTheme {
        Box(Modifier.background(MeetlyRoomColors.background).padding(8.dp).size(360.dp, 640.dp)) {
            val names = listOf("Rina Kartika", "Budi Santoso", "Ayu Lestari", "Dimas Pratama", "Sari Wulandari")
            VideoGrid(count = names.size) { index, tileModifier ->
                VideoTile(
                    name = names[index],
                    microphoneOn = index % 2 == 0,
                    speaking = index == 1,
                    role = if (index == 0) MeetlyRole.Host else null,
                    modifier = tileModifier,
                )
            }
        }
    }
}
