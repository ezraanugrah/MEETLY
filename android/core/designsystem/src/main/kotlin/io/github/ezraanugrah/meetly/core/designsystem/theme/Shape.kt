package io.github.ezraanugrah.meetly.core.designsystem.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Shapes
import androidx.compose.ui.unit.dp

/** Radius tokens from docs/DESIGN_SYSTEM.md §4. */
object MeetlyRadius {
    val xs = 6.dp   // badges
    val sm = 12.dp  // buttons, fields, control buttons
    val md = 16.dp  // cards, tiles
    val lg = 24.dp  // sheets, dialogs
}

internal val MeetlyShapes = Shapes(
    extraSmall = RoundedCornerShape(MeetlyRadius.xs),
    small = RoundedCornerShape(MeetlyRadius.sm),
    medium = RoundedCornerShape(MeetlyRadius.md),
    large = RoundedCornerShape(MeetlyRadius.lg),
    extraLarge = RoundedCornerShape(MeetlyRadius.lg),
)
