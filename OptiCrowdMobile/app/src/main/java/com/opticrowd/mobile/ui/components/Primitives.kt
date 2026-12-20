package com.opticrowd.mobile.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.opticrowd.mobile.data.ScheduleItem
import com.opticrowd.mobile.ui.theme.EyebrowStyle
import com.opticrowd.mobile.ui.theme.OptiCrowdRadius
import com.opticrowd.mobile.ui.theme.OptiCrowdThemeTokens
import com.opticrowd.mobile.util.QrCodeGenerator

enum class BadgeTone { PRIMARY, SUCCESS, CAUTION, ERROR, INFO, NEUTRAL }
enum class OptiButtonVariant { PRIMARY, SECONDARY, OUTLINE, DANGER, GRADIENT }

@Composable
fun OptiButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    variant: OptiButtonVariant = OptiButtonVariant.PRIMARY,
    icon: ImageVector? = null,
    enabled: Boolean = true,
    loading: Boolean = false,
    minHeight: Dp = 52.dp,
) {
    val c = OptiCrowdThemeTokens.colors
    val shape = RoundedCornerShape(16.dp)

    if (variant == OptiButtonVariant.OUTLINE) {
        OutlinedButton(
            onClick = onClick,
            enabled = enabled && !loading,
            shape = shape,
            border = BorderStroke(1.dp, c.borderStrong),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = c.text),
            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 12.dp),
            modifier = modifier.heightIn(min = minHeight),
        ) {
            ButtonInner(text, icon, loading, c.text)
        }
        return
    }

    if (variant == OptiButtonVariant.GRADIENT) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = modifier
                .heightIn(min = minHeight)
                .clip(shape)
                .background(if (enabled) c.orbBrush else Brush.linearGradient(listOf(c.border, c.border)))
                .clickable(enabled = enabled && !loading, onClick = onClick)
                .padding(horizontal = 20.dp, vertical = 12.dp),
        ) {
            ButtonInner(text, icon, loading, Color.White)
        }
        return
    }

    val (container, content) = when (variant) {
        OptiButtonVariant.PRIMARY -> c.ctaBg to c.ctaText
        OptiButtonVariant.SECONDARY -> c.primarySoft to c.primaryInk
        OptiButtonVariant.DANGER -> c.error to Color.White
        else -> c.ctaBg to c.ctaText
    }

    Button(
        onClick = onClick,
        enabled = enabled && !loading,
        shape = shape,
        elevation = ButtonDefaults.buttonElevation(defaultElevation = 0.dp, pressedElevation = 0.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = container,
            contentColor = content,
            disabledContainerColor = c.surfaceMuted,
            disabledContentColor = c.textMuted,
        ),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
        modifier = modifier.heightIn(min = minHeight),
    ) {
        ButtonInner(text, icon, loading, content)
    }
}

@Composable
private fun ButtonInner(text: String, icon: ImageVector?, loading: Boolean, contentColor: Color) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (loading) {
            CircularProgressIndicator(
                modifier = Modifier.size(18.dp),
                strokeWidth = 2.dp,
                color = contentColor,
            )
            Spacer(Modifier.width(8.dp))
        } else if (icon != null) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(18.dp), tint = contentColor)
            Spacer(Modifier.width(8.dp))
        }
        Text(
            text = text,
            style = MaterialTheme.typography.labelLarge,
            color = contentColor,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun StatusBadge(
    label: String,
    tone: BadgeTone = BadgeTone.NEUTRAL,
    showDot: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val c = OptiCrowdThemeTokens.colors
    val (bg, fg, dotColor) = when (tone) {
        BadgeTone.PRIMARY -> Triple(c.primarySoft, c.primaryInk, c.primary)
        BadgeTone.SUCCESS -> Triple(c.successSoft, c.successInk, c.success)
        BadgeTone.CAUTION -> Triple(c.cautionSoft, c.cautionInk, c.caution)
        BadgeTone.ERROR -> Triple(c.errorSoft, c.errorInk, c.error)
        BadgeTone.INFO -> Triple(c.infoSoft, c.infoInk, c.accent)
        BadgeTone.NEUTRAL -> Triple(c.surfaceMuted, c.textSecondary, c.textMuted)
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        modifier = modifier
            .clip(RoundedCornerShape(OptiCrowdRadius.Pill))
            .background(bg)
            .padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        if (showDot) {
            Box(
                Modifier
                    .size(6.dp)
                    .clip(CircleShape)
                    .background(dotColor)
            )
        }
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
            color = fg,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun AlertBanner(
    message: String,
    tone: BadgeTone = BadgeTone.INFO,
    modifier: Modifier = Modifier,
) {
    val c = OptiCrowdThemeTokens.colors
    val (bg, fg, icon) = when (tone) {
        BadgeTone.CAUTION -> Triple(c.cautionSoft, c.cautionInk, Icons.Rounded.WarningAmber)
        BadgeTone.ERROR -> Triple(c.errorSoft, c.errorInk, Icons.Rounded.ErrorOutline)
        BadgeTone.SUCCESS -> Triple(c.successSoft, c.successInk, Icons.Rounded.Info)
        else -> Triple(c.infoSoft, c.infoInk, Icons.Rounded.Info)
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(OptiCrowdRadius.Md))
            .background(bg)
            .border(1.dp, fg.copy(alpha = 0.16f), RoundedCornerShape(OptiCrowdRadius.Md))
            .padding(horizontal = 14.dp, vertical = 12.dp),
    ) {
        Icon(icon, contentDescription = null, tint = fg, modifier = Modifier.size(18.dp))
        Text(
            text = message,
            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
            color = fg,
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
fun BentoCard(
    modifier: Modifier = Modifier,
    containerColor: Color? = null,
    borderColor: Color? = null,
    cornerRadius: Dp = OptiCrowdRadius.Lg,
    padding: PaddingValues = PaddingValues(18.dp),
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val shape = RoundedCornerShape(cornerRadius)
    val bg = containerColor ?: c.surface
    val border = borderColor ?: c.border
    val clickMod = if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier

    Surface(
        shape = shape,
        color = bg,
        border = if (border == Color.Transparent) null else BorderStroke(1.dp, border),
        shadowElevation = 0.dp,
        modifier = modifier
            .clip(shape)
            .then(clickMod),
    ) {
        Column(modifier = Modifier.padding(padding), content = content)
    }
}

@Composable
fun SegmentedTabs(
    options: List<String>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = OptiCrowdThemeTokens.colors
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(OptiCrowdRadius.Pill))
            .background(c.surfaceMuted)
            .border(1.dp, c.border, RoundedCornerShape(OptiCrowdRadius.Pill))
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        options.forEachIndexed { idx, label ->
            val active = idx == selectedIndex
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 40.dp)
                    .clip(RoundedCornerShape(OptiCrowdRadius.Pill))
                    .background(if (active) c.surface else Color.Transparent)
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                    ) { onSelect(idx) }
                    .padding(horizontal = 8.dp, vertical = 6.dp),
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium.copy(
                        fontWeight = if (active) FontWeight.Bold else FontWeight.SemiBold
                    ),
                    color = if (active) c.text else c.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
fun CircularIconAction(
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    badgeDot: Boolean = false,
    tint: Color? = null,
) {
    val c = OptiCrowdThemeTokens.colors
    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .size(44.dp)
            .clip(CircleShape)
            .background(c.surface)
            .border(1.dp, c.border, CircleShape)
            .clickable(onClick = onClick),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = tint ?: c.text,
            modifier = Modifier.size(19.dp),
        )
        if (badgeDot) {
            Box(
                Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = 9.dp, end = 9.dp)
                    .size(9.dp)
                    .clip(CircleShape)
                    .background(c.surface)
                    .padding(1.5.dp)
                    .clip(CircleShape)
                    .background(c.error)
            )
        }
    }
}

@Composable
fun SimpleBackHeader(
    title: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    trailing: @Composable (() -> Unit)? = null,
) {
    val c = OptiCrowdThemeTokens.colors
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier
            .fillMaxWidth()
            .height(62.dp)
            .background(c.topBarBg)
            .padding(horizontal = 12.dp),
    ) {
        IconButton(onClick = onBack, modifier = Modifier.size(48.dp)) {
            Icon(Icons.Rounded.ArrowBack, contentDescription = "Back", tint = c.text)
        }
        Text(
            text = title,
            style = MaterialTheme.typography.titleLarge,
            color = c.text,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        trailing?.invoke()
    }
}

/** Pure white quiet-zone QR code card (NEVER inverted in dark mode!). */
@Composable
fun QrCodeCard(
    content: String,
    codeLabel: String,
    caption: String,
    modifier: Modifier = Modifier,
    size: Dp = 200.dp,
) {
    val bitmap = remember(content) { QrCodeGenerator.generate(content, 512) }
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(OptiCrowdRadius.Lg))
            .background(Color.White)
            .border(1.dp, Color(0xFFE8DDD4), RoundedCornerShape(OptiCrowdRadius.Lg))
            .padding(20.dp),
    ) {
        Image(
            bitmap = bitmap.asImageBitmap(),
            contentDescription = "QR code $codeLabel",
            modifier = Modifier.size(size),
        )
        Spacer(Modifier.height(12.dp))
        Text(
            text = codeLabel,
            style = EyebrowStyle.copy(fontSize = 14.sp, letterSpacing = 1.6.sp),
            color = Color(0xFF1D1412),
        )
        Spacer(Modifier.height(4.dp))
        Text(
            text = caption,
            style = MaterialTheme.typography.bodySmall,
            color = Color(0xFF695751),
        )
    }
}

@Composable
fun ScheduleRow(
    item: ScheduleItem,
    saved: Boolean,
    onToggleSave: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = OptiCrowdThemeTokens.colors
    val tone = when (item.status) {
        "live" -> BadgeTone.PRIMARY
        "delayed" -> BadgeTone.CAUTION
        "cancelled" -> BadgeTone.ERROR
        else -> BadgeTone.SUCCESS
    }
    val statusLabel = when (item.status) {
        "live" -> "Live now"
        "delayed" -> "Delayed"
        "cancelled" -> "Cancelled"
        else -> "On time"
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 10.dp),
    ) {
        Column(modifier = Modifier.width(56.dp)) {
            Text(
                text = item.time,
                style = MaterialTheme.typography.titleSmall,
                color = if (item.status == "cancelled") c.textMuted else c.text,
            )
            Text(
                text = item.endTime,
                style = MaterialTheme.typography.bodySmall,
                color = c.textMuted,
            )
        }
        Column(modifier = Modifier.weight(1f).padding(horizontal = 8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = item.title,
                    style = MaterialTheme.typography.titleSmall,
                    color = c.text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                StatusBadge(statusLabel, tone, showDot = item.status == "live")
            }
            Text(
                text = "${item.artist} · ${item.stage}",
                style = MaterialTheme.typography.bodySmall,
                color = c.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (item.delayNote != null) {
                Text(
                    text = item.delayNote,
                    style = MaterialTheme.typography.bodySmall,
                    color = if (item.status == "cancelled") c.errorInk else c.cautionInk,
                )
            }
        }
        IconButton(onClick = onToggleSave, modifier = Modifier.size(44.dp)) {
            Icon(
                imageVector = if (saved) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                contentDescription = if (saved) "Remove reminder" else "Save reminder",
                tint = if (saved) c.primary else c.textMuted,
            )
        }
    }
}

@Composable
fun SponsorOfferCard(
    sponsor: String,
    title: String,
    offer: String,
    onViewOffer: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = OptiCrowdThemeTokens.colors
    BentoCard(
        containerColor = c.surfaceMuted,
        modifier = modifier.fillMaxWidth(),
        padding = PaddingValues(18.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            StatusBadge("SPONSORED · $sponsor", BadgeTone.INFO)
            Text(
                text = "No pop-ups",
                style = MaterialTheme.typography.bodySmall,
                color = c.textMuted,
            )
        }
        Spacer(Modifier.height(10.dp))
        Text(text = title, style = MaterialTheme.typography.titleMedium, color = c.text)
        Spacer(Modifier.height(4.dp))
        Text(text = offer, style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
        Spacer(Modifier.height(12.dp))
        OptiButton(
            text = "View Offer",
            onClick = onViewOffer,
            variant = OptiButtonVariant.OUTLINE,
            minHeight = 44.dp,
        )
    }
}
