package com.opticrowd.mobile.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowOutward
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.ConfirmationNumber
import androidx.compose.material.icons.rounded.LocalCafe
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.opticrowd.mobile.data.Announcement
import com.opticrowd.mobile.data.ConnectionHealth
import com.opticrowd.mobile.data.EventSummary
import com.opticrowd.mobile.data.MockData
import com.opticrowd.mobile.ui.components.AlertBanner
import com.opticrowd.mobile.ui.components.BadgeTone
import com.opticrowd.mobile.ui.components.BentoCard
import com.opticrowd.mobile.ui.components.OptiButton
import com.opticrowd.mobile.ui.components.OptiButtonVariant
import com.opticrowd.mobile.ui.components.ScheduleRow
import com.opticrowd.mobile.ui.components.SponsorOfferCard
import com.opticrowd.mobile.ui.components.StatusBadge
import com.opticrowd.mobile.ui.theme.EyebrowStyle
import com.opticrowd.mobile.ui.theme.OptiCrowdRadius
import com.opticrowd.mobile.ui.theme.OptiCrowdThemeTokens
import com.opticrowd.mobile.util.I18n

@Composable
fun HomeScreen(
    activeEvent: EventSummary,
    announcements: List<Announcement>,
    savedScheduleIds: Set<String>,
    offline: Boolean,
    connectionHealth: ConnectionHealth,
    onJoinLightShow: () -> Unit,
    onOpenLineup: () -> Unit,
    onOpenShop: () -> Unit,
    onOpenBookTickets: () -> Unit,
    onOpenMap: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenRewards: () -> Unit,
    onToggleSaveSchedule: (String) -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val locale = OptiCrowdThemeTokens.locale
    val nextShow = MockData.SCHEDULE_ITEMS.getOrNull(1) ?: MockData.SCHEDULE_ITEMS.first()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (offline || connectionHealth == ConnectionHealth.OFFLINE) {
            item {
                AlertBanner(I18n.tr(locale, "offlineBanner"), BadgeTone.CAUTION)
            }
        }

        // Row 1: Hero Card
        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(256.dp)
                    .clip(RoundedCornerShape(OptiCrowdRadius.Xl))
                    .clickable(onClick = onJoinLightShow),
            ) {
                Image(
                    painter = painterResource(activeEvent.imageRes),
                    contentDescription = activeEvent.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(Color(0x28100B11), Color(0xCC1A1014), Color(0xEC100B11))
                            )
                        )
                )
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(20.dp),
                    verticalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        StatusBadge("${activeEvent.dateLabel} · ${activeEvent.nextShowTime}", BadgeTone.PRIMARY, showDot = true)
                        StatusBadge("Guest-ready", BadgeTone.NEUTRAL)
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(activeEvent.title, style = MaterialTheme.typography.headlineLarge, color = Color.White)
                        Text(
                            "${activeEvent.venue} · ${activeEvent.nextShowTitle}",
                            style = MaterialTheme.typography.bodySmall,
                            color = Color.White.copy(alpha = 0.84f),
                        )
                        Spacer(Modifier.height(6.dp))
                        OptiButton(
                            text = I18n.tr(locale, "joinLightShow"),
                            icon = Icons.Rounded.AutoAwesome,
                            variant = OptiButtonVariant.GRADIENT,
                            onClick = onJoinLightShow,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }

        // Row 1B: Next cue coral-gradient countdown + Spotlight Up-Next amber tile
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(146.dp)
                        .clip(RoundedCornerShape(OptiCrowdRadius.Lg))
                        .background(
                            Brush.linearGradient(
                                colors = listOf(Color(0xFFE0432D), Color(0xFFB83124), Color(0xFF4A1B27))
                            )
                        )
                        .clickable(onClick = onJoinLightShow)
                        .padding(16.dp),
                ) {
                    Column(
                        modifier = Modifier.fillMaxSize(),
                        verticalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("NEXT CUE", style = EyebrowStyle, color = Color.White.copy(alpha = 0.85f))
                            Icon(Icons.Rounded.ArrowOutward, contentDescription = null, tint = Color.White.copy(alpha = 0.85f), modifier = Modifier.size(16.dp))
                        }
                        Column {
                            Text(
                                "02:22",
                                style = MaterialTheme.typography.displayLarge.copy(fontSize = 36.sp),
                                color = Color.White,
                            )
                            Text(
                                "Main Stage · Guest-ready",
                                style = MaterialTheme.typography.bodySmall,
                                color = Color.White.copy(alpha = 0.84f),
                                maxLines = 1,
                            )
                        }
                    }
                }

                BentoCard(
                    containerColor = c.accentSoft,
                    borderColor = Color.Transparent,
                    padding = PaddingValues(16.dp),
                    onClick = onOpenLineup,
                    modifier = Modifier.weight(1f).height(146.dp),
                ) {
                    Column(
                        modifier = Modifier.fillMaxSize(),
                        verticalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            StatusBadge("At ${nextShow.time}", BadgeTone.CAUTION, showDot = true)
                            Icon(Icons.Rounded.ArrowOutward, contentDescription = null, tint = c.accentInk, modifier = Modifier.size(16.dp))
                        }
                        Column {
                            Text(
                                nextShow.title,
                                style = MaterialTheme.typography.titleMedium,
                                color = c.text,
                                maxLines = 2,
                            )
                            Text(
                                nextShow.stage,
                                style = MaterialTheme.typography.bodySmall,
                                color = c.textSecondary,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
        }





        item {
            BentoCard(
                containerColor = c.successSoft,
                borderColor = Color.Transparent,
                onClick = onOpenMap,
                modifier = Modifier.fillMaxWidth(),
                padding = PaddingValues(16.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Icon(Icons.Rounded.Map, contentDescription = null, tint = c.successInk, modifier = Modifier.size(22.dp))
                        Column {
                            Text(I18n.tr(locale, "venueMap"), style = MaterialTheme.typography.titleMedium, color = c.text)
                            Text("Stages, snacks, washrooms & exits", style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                        }
                    }
                    Icon(Icons.Rounded.ArrowOutward, contentDescription = null, tint = c.successInk)
                }
            }
        }

        // Next up schedule card
        item {
            BentoCard(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(I18n.tr(locale, "nextUp"), style = MaterialTheme.typography.headlineMedium, color = c.text)
                    Text(
                        "Timeline →",
                        style = MaterialTheme.typography.labelLarge,
                        color = c.primaryInk,
                        modifier = Modifier.clickable(onClick = onOpenLineup),
                    )
                }
                Spacer(Modifier.height(4.dp))
                MockData.SCHEDULE_ITEMS.take(3).forEachIndexed { idx, item ->
                    if (idx > 0) HorizontalDivider(color = c.border)
                    ScheduleRow(
                        item = item,
                        saved = item.id in savedScheduleIds,
                        onToggleSave = { onToggleSaveSchedule(item.id) },
                    )
                }
            }
        }

        // Operational updates
        item {
            BentoCard(containerColor = c.surfaceMuted, modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(I18n.tr(locale, "announcements"), style = MaterialTheme.typography.titleLarge, color = c.text)
                    Text(
                        "All →",
                        style = MaterialTheme.typography.labelLarge,
                        color = c.primaryInk,
                        modifier = Modifier.clickable(onClick = onOpenNotifications),
                    )
                }
                Spacer(Modifier.height(8.dp))
                announcements.forEachIndexed { idx, a ->
                    if (idx > 0) HorizontalDivider(color = c.border, modifier = Modifier.padding(vertical = 8.dp))
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(
                            Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(
                                    when (a.severity) {
                                        "caution" -> c.caution
                                        "success" -> c.success
                                        else -> c.primary
                                    }
                                )
                        )
                        Text(a.timestamp, style = EyebrowStyle, color = c.textMuted)
                    }
                    Spacer(Modifier.height(3.dp))
                    Text(a.title, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold), color = c.text)
                    Text(a.body, style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                }
            }
        }

        item { Spacer(Modifier.height(84.dp)) }
    }
}
