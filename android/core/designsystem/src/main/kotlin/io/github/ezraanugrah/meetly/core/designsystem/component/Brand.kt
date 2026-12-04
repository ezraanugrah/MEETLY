package io.github.ezraanugrah.meetly.core.designsystem.component

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.ezraanugrah.meetly.core.designsystem.icon.MeetlyIcons
import io.github.ezraanugrah.meetly.core.designsystem.theme.MeetlyTheme

/** App mark: white video camera on a purple rounded square (same as the launcher icon). */
@Composable
fun MeetlyLogo(modifier: Modifier = Modifier, size: Dp = 64.dp) {
    Box(
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape(size * 0.28f))
            .background(MaterialTheme.colorScheme.primary)
            .clearAndSetSemantics {},
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            painterResource(MeetlyIcons.VideocamFilled),
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onPrimary,
            modifier = Modifier.size(size * 0.5f),
        )
    }
}

/**
 * Placeholder illustration in the reference's flat purple style: four people in video tiles
 * above a small control bar. Decorative; replaced when final artwork is supplied.
 */
@Composable
fun MeetingIllustration(modifier: Modifier = Modifier) {
    val surface = MaterialTheme.colorScheme.surface
    val people = listOf(
        MaterialTheme.colorScheme.primary,
        MeetlyTheme.colors.success,
        MeetlyTheme.colors.info,
        MeetlyTheme.colors.warning,
    )
    val tiles = people.map { it.copy(alpha = 0.18f).compositeOver(surface) }
    val bar = MaterialTheme.colorScheme.surfaceVariant
    val dots = listOf(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.primary, MeetlyTheme.colors.danger)
    Canvas(
        modifier
            .aspectRatio(1.1f)
            .clearAndSetSemantics {},
    ) {
        val gap = size.width * 0.04f
        val tileWidth = (size.width - gap) / 2
        val tileHeight = (size.height * 0.84f - gap) / 2
        for (index in 0 until 4) {
            val left = (index % 2) * (tileWidth + gap)
            val top = (index / 2) * (tileHeight + gap)
            drawRoundRect(tiles[index], Offset(left, top), Size(tileWidth, tileHeight), CornerRadius(tileWidth * 0.12f))
            val centerX = left + tileWidth / 2
            drawCircle(people[index], radius = tileHeight * 0.16f, center = Offset(centerX, top + tileHeight * 0.42f))
            val shoulders = Size(tileWidth * 0.52f, tileHeight * 0.5f)
            drawArc(
                color = people[index],
                startAngle = 180f,
                sweepAngle = 180f,
                useCenter = true,
                topLeft = Offset(centerX - shoulders.width / 2, top + tileHeight * 0.66f),
                size = shoulders,
            )
        }
        val barWidth = size.width * 0.5f
        val barHeight = size.height * 0.1f
        val barTop = size.height - barHeight
        drawRoundRect(bar, Offset((size.width - barWidth) / 2, barTop), Size(barWidth, barHeight), CornerRadius(barHeight / 2))
        dots.forEachIndexed { index, color ->
            drawCircle(
                color,
                radius = barHeight * 0.26f,
                center = Offset(size.width / 2 + (index - 1) * barWidth * 0.28f, barTop + barHeight / 2),
            )
        }
    }
}
