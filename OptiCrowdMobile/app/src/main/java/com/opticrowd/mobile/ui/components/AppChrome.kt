package com.opticrowd.mobile.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.Explore
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.ShoppingBag
import androidx.compose.material.icons.rounded.Wallet
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.opticrowd.mobile.data.EventSummary
import com.opticrowd.mobile.data.MockData
import com.opticrowd.mobile.data.TabId
import com.opticrowd.mobile.data.UserProfile
import com.opticrowd.mobile.ui.theme.EyebrowStyle
import com.opticrowd.mobile.ui.theme.OptiCrowdRadius
import com.opticrowd.mobile.ui.theme.OptiCrowdThemeTokens
import com.opticrowd.mobile.util.I18n

/** Subtle radial sunset ambient wash behind the entire app shell. */
@Composable
fun AmbientSunsetBackground(modifier: Modifier = Modifier) {
    val c = OptiCrowdThemeTokens.colors
    Canvas(modifier = modifier.fillMaxSize().background(c.bg)) {
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(c.primary.copy(alpha = 0.11f), Color.Transparent),
                center = Offset(size.width * 0.12f, 0f),
                radius = size.maxDimension * 0.48f,
            ),
            radius = size.maxDimension * 0.48f,
            center = Offset(size.width * 0.12f, 0f),
        )
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(c.accent.copy(alpha = 0.10f), Color.Transparent),
                center = Offset(size.width * 0.90f, size.height * 0.08f),
                radius = size.maxDimension * 0.42f,
            ),
            radius = size.maxDimension * 0.42f,
            center = Offset(size.width * 0.90f, size.height * 0.08f),
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OptiTopAppBar(
    title: String? = null,
    showEventSelector: Boolean = false,
    activeEvent: EventSummary,
    user: UserProfile,
    unreadCount: Int,
    onToggleTheme: () -> Unit,
    onSelectEvent: (String) -> Unit,
    onOpenJoinQr: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenProfile: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    var selectorOpen by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(c.topBarBg)
            .windowInsetsPadding(WindowInsets.statusBars)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier
                .fillMaxWidth()
                .height(62.dp)
                .padding(horizontal = 16.dp),
        ) {
            if (showEventSelector) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(16.dp))
                        .clickable { selectorOpen = true }
                        .padding(vertical = 4.dp, horizontal = 2.dp),
                ) {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .size(36.dp)
                            .shadow(
                                elevation = 8.dp,
                                shape = RoundedCornerShape(12.dp),
                                ambientColor = c.primaryGlow,
                                spotColor = c.primaryGlow,
                            )
                            .clip(RoundedCornerShape(12.dp))
                            .background(c.brandBrush),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.AutoAwesome,
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                    Spacer(Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "OPTICROWD",
                            style = EyebrowStyle.copy(fontSize = 10.sp),
                            color = c.primaryInk,
                            maxLines = 1,
                        )
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = activeEvent.title,
                                style = MaterialTheme.typography.titleMedium,
                                color = c.text,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                            Icon(
                                imageVector = Icons.Rounded.KeyboardArrowDown,
                                contentDescription = "Switch event",
                                tint = c.textSecondary,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }
            } else {
                Text(
                    text = title.orEmpty(),
                    style = MaterialTheme.typography.titleLarge,
                    color = c.text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
            }

            Spacer(Modifier.width(8.dp))

            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CircularIconAction(
                    icon = if (c.isDark) Icons.Rounded.DarkMode else Icons.Rounded.LightMode,
                    contentDescription = if (c.isDark) "Switch to Daylight mode" else "Switch to Night mode",
                    tint = if (c.isDark) c.accentInk else c.cautionInk,
                    onClick = onToggleTheme,
                )
                CircularIconAction(
                    icon = Icons.Rounded.Notifications,
                    contentDescription = "Notifications",
                    badgeDot = unreadCount > 0,
                    onClick = onOpenNotifications,
                )
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .then(
                            if (user.isGuest) Modifier.background(c.ctaBg)
                            else Modifier.background(c.brandBrush)
                        )
                        .clickable(onClick = onOpenProfile),
                ) {
                    if (user.isGuest) {
                        Icon(
                            imageVector = Icons.Rounded.Person,
                            contentDescription = "Profile & Settings",
                            tint = c.ctaText,
                            modifier = Modifier.size(19.dp),
                        )
                    } else {
                        Text(
                            text = user.name.take(1).uppercase(),
                            style = MaterialTheme.typography.titleSmall,
                            color = Color.White,
                        )
                    }
                }
            }
        }
        HorizontalDivider(thickness = 1.dp, color = c.border)
    }

    if (selectorOpen) {
        ModalBottomSheet(
            onDismissRequest = { selectorOpen = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = c.surfaceElevated,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Select Event", style = MaterialTheme.typography.headlineMedium, color = c.text)
                Text(
                    "Switch between active festival hubs",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.textSecondary,
                )
                Spacer(Modifier.height(4.dp))
                MockData.EVENTS.forEach { ev ->
                    val isActive = ev.id == activeEvent.id
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(OptiCrowdRadius.Md))
                            .background(if (isActive) c.primarySoft else c.bg)
                            .border(
                                width = if (isActive) 1.5.dp else 1.dp,
                                color = if (isActive) c.primary else c.border,
                                shape = RoundedCornerShape(OptiCrowdRadius.Md),
                            )
                            .clickable {
                                onSelectEvent(ev.id)
                                selectorOpen = false
                            }
                            .padding(12.dp),
                    ) {
                        Image(
                            painter = painterResource(ev.imageRes),
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.size(48.dp).clip(RoundedCornerShape(12.dp)),
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(ev.title, style = MaterialTheme.typography.titleSmall, color = c.text)
                            Text(
                                "${ev.venue} · ${ev.dateLabel}",
                                style = MaterialTheme.typography.bodySmall,
                                color = c.textSecondary,
                            )
                        }
                        if (isActive) {
                            StatusBadge("Active", BadgeTone.PRIMARY)
                        }
                    }
                }
                Spacer(Modifier.height(4.dp))
                OptiButton(
                    text = "+ Join another event with QR or code",
                    onClick = {
                        selectorOpen = false
                        onOpenJoinQr()
                    },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
fun OptiBottomNav(
    activeTab: TabId,
    cartCount: Int,
    onSelectTab: (TabId) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = OptiCrowdThemeTokens.colors
    val locale = OptiCrowdThemeTokens.locale

    val tabs = listOf(
        Triple(TabId.HOME, I18n.tr(locale, "home"), Icons.Rounded.Home),
        Triple(TabId.SHOW, I18n.tr(locale, "lightShow"), Icons.Rounded.AutoAwesome),
        Triple(TabId.WALLET, I18n.tr(locale, "wallet"), Icons.Rounded.Wallet),
    )

    Box(
        modifier = modifier
            .fillMaxWidth()
            .background(c.navBg)
            .windowInsetsPadding(WindowInsets.navigationBars),
    ) {
        HorizontalDivider(
            thickness = 1.dp,
            color = c.border,
            modifier = Modifier.align(Alignment.TopCenter),
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(76.dp)
                .padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            tabs.forEach { (id, label, icon) ->
                val isSelected = activeTab == id
                if (id == TabId.SHOW) {
                    // Center floating orb lifted 20dp above the nav bar with 4dp bg ring
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                        modifier = Modifier
                            .weight(1f)
                            .offset(y = (-20).dp)
                            .clickable { onSelectTab(id) },
                    ) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(66.dp)
                                .clip(CircleShape)
                                .background(c.bg)
                                .padding(4.dp)
                                .shadow(
                                    elevation = 14.dp,
                                    shape = CircleShape,
                                    ambientColor = c.primaryGlow,
                                    spotColor = c.primaryGlow,
                                )
                                .clip(CircleShape)
                                .background(c.orbBrush),
                        ) {
                            Icon(
                                imageVector = icon,
                                contentDescription = label,
                                tint = Color.White,
                                modifier = Modifier.size(26.dp),
                            )
                        }
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                            color = if (isSelected) c.primaryInk else c.textSecondary,
                            maxLines = 1,
                        )
                    }
                } else {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                        modifier = Modifier
                            .weight(1f)
                            .height(62.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .clickable { onSelectTab(id) },
                    ) {
                        Box {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(OptiCrowdRadius.Pill))
                                    .background(if (isSelected) c.primarySoft else Color.Transparent)
                                    .padding(horizontal = 14.dp, vertical = 4.dp),
                            ) {
                                Icon(
                                    imageVector = icon,
                                    contentDescription = label,
                                    tint = if (isSelected) c.primaryInk else c.textMuted,
                                    modifier = Modifier.size(21.dp),
                                )
                            }
                            if (id == TabId.SHOP && cartCount > 0) {
                                Box(
                                    contentAlignment = Alignment.Center,
                                    modifier = Modifier
                                        .align(Alignment.TopEnd)
                                        .offset(x = 2.dp, y = (-3).dp)
                                        .size(18.dp)
                                        .clip(CircleShape)
                                        .background(c.primary),
                                ) {
                                    Text(
                                        text = "$cartCount",
                                        color = Color.White,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                            }
                        }
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                                fontSize = 11.sp,
                            ),
                            color = if (isSelected) c.text else c.textMuted,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
    }
}
