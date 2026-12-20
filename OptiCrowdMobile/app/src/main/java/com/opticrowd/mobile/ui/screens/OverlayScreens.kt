package com.opticrowd.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccessibilityNew
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Contrast
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.DoneAll
import androidx.compose.material.icons.rounded.HelpOutline
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Login
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.MotionPhotosOff
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PrivacyTip
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.SignalWifiOff
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.opticrowd.mobile.data.Announcement
import com.opticrowd.mobile.data.AppSettings
import com.opticrowd.mobile.data.ConnectionHealth
import com.opticrowd.mobile.data.LocaleCode
import com.opticrowd.mobile.data.TextScaleMode
import com.opticrowd.mobile.data.ThemePreference
import com.opticrowd.mobile.data.UserProfile
import com.opticrowd.mobile.ui.components.AlertBanner
import com.opticrowd.mobile.ui.components.BadgeTone
import com.opticrowd.mobile.ui.components.BentoCard
import com.opticrowd.mobile.ui.components.OptiButton
import com.opticrowd.mobile.ui.components.OptiButtonVariant
import com.opticrowd.mobile.ui.components.SegmentedTabs
import com.opticrowd.mobile.ui.components.SimpleBackHeader
import com.opticrowd.mobile.ui.components.StatusBadge
import com.opticrowd.mobile.ui.theme.EyebrowStyle
import com.opticrowd.mobile.ui.theme.OptiCrowdRadius
import com.opticrowd.mobile.ui.theme.OptiCrowdThemeTokens
import com.opticrowd.mobile.util.I18n

@Composable
fun NotificationsOverlay(
    announcements: List<Announcement>,
    connectionHealth: ConnectionHealth,
    onMarkAllRead: () -> Unit,
    onBack: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val unreadCount = announcements.count { !it.read }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
            .windowInsetsPadding(WindowInsets.navigationBars),
    ) {
        SimpleBackHeader(
            title = "Updates & Alerts",
            onBack = onBack,
            trailing = {
                if (unreadCount > 0) {
                    TextButton(onClick = onMarkAllRead) {
                        Icon(
                            imageVector = Icons.Rounded.DoneAll,
                            contentDescription = null,
                            tint = c.primary,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = "Mark all read",
                            style = MaterialTheme.typography.labelMedium,
                            color = c.primary,
                        )
                    }
                }
            },
        )
        HorizontalDivider(thickness = 1.dp, color = c.border)

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (connectionHealth == ConnectionHealth.OFFLINE) {
                item {
                    AlertBanner(
                        message = "You are offline. Showing cached event announcements until connectivity returns.",
                        tone = BadgeTone.CAUTION,
                    )
                }
            }

            if (announcements.isEmpty()) {
                item {
                    BentoCard(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            text = "You're all caught up",
                            style = MaterialTheme.typography.titleMedium,
                            color = c.text,
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "Live cue notes, schedule shifts, and pickup reminders will appear here.",
                            style = MaterialTheme.typography.bodySmall,
                            color = c.textSecondary,
                        )
                    }
                }
            } else {
                items(announcements, key = { it.id }) { item ->
                    val dotColor = when (item.severity) {
                        "caution" -> c.caution
                        "success" -> c.success
                        else -> c.primary
                    }
                    val tone = when (item.severity) {
                        "caution" -> BadgeTone.CAUTION
                        "success" -> BadgeTone.SUCCESS
                        else -> BadgeTone.INFO
                    }
                    BentoCard(
                        containerColor = if (item.read) c.surface else c.surfaceMuted,
                        borderColor = if (item.read) c.border else c.borderStrong,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(8.dp)
                                        .clip(CircleShape)
                                        .background(if (item.read) c.textMuted.copy(alpha = 0.4f) else dotColor),
                                )
                                Text(
                                    text = item.timestamp.uppercase(),
                                    style = EyebrowStyle,
                                    color = c.textMuted,
                                )
                            }
                            StatusBadge(
                                label = when {
                                    !item.read -> "New"
                                    item.severity == "caution" -> "Notice"
                                    item.severity == "success" -> "Confirmed"
                                    else -> "Info"
                                },
                                tone = if (!item.read) BadgeTone.PRIMARY else tone,
                            )
                        }
                        Spacer(Modifier.height(8.dp))
                        Text(
                            text = item.title,
                            style = MaterialTheme.typography.titleMedium,
                            color = c.text,
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = item.body,
                            style = MaterialTheme.typography.bodyMedium,
                            color = c.textSecondary,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileSettingsOverlay(
    user: UserProfile,
    settings: AppSettings,
    themePreference: ThemePreference,
    connectionHealth: ConnectionHealth,
    cloudHealthStatus: String,
    isCheckingCloudHealth: Boolean = false,
    participantId: String,
    onBack: () -> Unit,
    onOpenWelcome: () -> Unit,
    onSignOut: () -> Unit,
    onThemeChange: (ThemePreference) -> Unit,
    onLocaleChange: (LocaleCode) -> Unit,
    onTextScaleChange: (TextScaleMode) -> Unit,
    onReducedMotionChange: (Boolean) -> Unit,
    onLowPowerChange: (Boolean) -> Unit,
    onNotificationsChange: (Boolean) -> Unit,
    onCheckCloudConnection: () -> Unit,
    onOpenHelp: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val locale = OptiCrowdThemeTokens.locale

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
            .windowInsetsPadding(WindowInsets.navigationBars),
    ) {
        SimpleBackHeader(
            title = I18n.tr(locale, "profile"),
            onBack = onBack,
        )
        HorizontalDivider(thickness = 1.dp, color = c.border)

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // Account Card
            item {
                BentoCard(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(52.dp)
                                .clip(CircleShape)
                                .let { mod ->
                                    if (user.isGuest) mod.background(c.ctaBg) else mod.background(c.orbBrush)
                                },
                        ) {
                            if (user.isGuest) {
                                Icon(
                                    imageVector = Icons.Rounded.Person,
                                    contentDescription = null,
                                    tint = c.ctaText,
                                    modifier = Modifier.size(26.dp),
                                )
                            } else {
                                Text(
                                    text = user.name.take(1).uppercase(),
                                    style = MaterialTheme.typography.titleLarge,
                                    color = Color.White,
                                )
                            }
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    text = user.name,
                                    style = MaterialTheme.typography.titleMedium,
                                    color = c.text,
                                )
                                StatusBadge(
                                    label = if (user.isGuest) "Guest" else "Member",
                                    tone = if (user.isGuest) BadgeTone.NEUTRAL else BadgeTone.SUCCESS,
                                )
                            }
                            Spacer(Modifier.height(2.dp))
                            Text(
                                text = if (user.isGuest) {
                                    "Light shows work without an account. Sign in to sync passes."
                                } else {
                                    user.contact.ifBlank { "Signed in" }
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = c.textSecondary,
                            )
                        }
                    }
                    Spacer(Modifier.height(14.dp))
                    if (user.isGuest) {
                        OptiButton(
                            text = "Sign Up or Log In",
                            onClick = onOpenWelcome,
                            variant = OptiButtonVariant.PRIMARY,
                            icon = Icons.Rounded.Login,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    } else {
                        OptiButton(
                            text = "Sign Out to Guest Mode",
                            onClick = onSignOut,
                            variant = OptiButtonVariant.OUTLINE,
                            icon = Icons.Rounded.Logout,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }

            // Appearance & Accessibility
            item {
                Text(
                    text = "APPEARANCE & ACCESSIBILITY",
                    style = EyebrowStyle,
                    color = c.textMuted,
                    modifier = Modifier.padding(start = 4.dp),
                )
            }
            item {
                BentoCard(
                    modifier = Modifier.fillMaxWidth(),
                    padding = PaddingValues(16.dp),
                ) {
                    Text(
                        text = "Theme",
                        style = MaterialTheme.typography.titleSmall,
                        color = c.text,
                    )
                    Spacer(Modifier.height(8.dp))
                    SegmentedTabs(
                        options = listOf("Auto", "Day", "Night"),
                        selectedIndex = themePreference.ordinal,
                        onSelect = { onThemeChange(ThemePreference.entries[it]) },
                    )

                    Spacer(Modifier.height(16.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Rounded.Language, contentDescription = null, tint = c.textSecondary, modifier = Modifier.size(18.dp))
                        Text(
                            text = "Language / Direction",
                            style = MaterialTheme.typography.titleSmall,
                            color = c.text,
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                    SegmentedTabs(
                        options = listOf("English (LTR)", "العربية (RTL)"),
                        selectedIndex = settings.locale.ordinal,
                        onSelect = { onLocaleChange(LocaleCode.entries[it]) },
                    )

                    Spacer(Modifier.height(16.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Rounded.AccessibilityNew, contentDescription = null, tint = c.textSecondary, modifier = Modifier.size(18.dp))
                        Text(
                            text = "Text Size",
                            style = MaterialTheme.typography.titleSmall,
                            color = c.text,
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                    SegmentedTabs(
                        options = listOf("Default", "Large 112%", "XL 122%"),
                        selectedIndex = settings.textScale.ordinal,
                        onSelect = { onTextScaleChange(TextScaleMode.entries[it]) },
                    )

                    Spacer(Modifier.height(12.dp))
                    HorizontalDivider(color = c.border)
                    SettingsToggleRow(
                        icon = Icons.Rounded.MotionPhotosOff,
                        title = "Reduced Motion",
                        subtitle = "Disables animations and enforces calm light-show cues",
                        checked = settings.reducedMotion,
                        onCheckedChange = onReducedMotionChange,
                    )
                    HorizontalDivider(color = c.border)
                    SettingsToggleRow(
                        icon = Icons.Rounded.DarkMode,
                        title = "OLED Low-Power Night",
                        subtitle = "Uses ultra-dark #070408 surfaces in Night Mode",
                        checked = settings.lowPowerPreference,
                        onCheckedChange = onLowPowerChange,
                    )
                    HorizontalDivider(color = c.border)
                    SettingsToggleRow(
                        icon = Icons.Rounded.NotificationsActive,
                        title = "Event Notifications",
                        subtitle = "Cue countdowns, schedule changes, and pickup ready alerts",
                        checked = settings.notificationsEnabled,
                        onCheckedChange = onNotificationsChange,
                    )
                }
            }

            // Permissions & Connectivity (Privacy-safe high-level summary ONLY)
            item {
                Text(
                    text = "PERMISSIONS & CONNECTIVITY",
                    style = EyebrowStyle,
                    color = c.textMuted,
                    modifier = Modifier.padding(start = 4.dp),
                )
            }
            item {
                BentoCard(modifier = Modifier.fillMaxWidth()) {
                    StatusReadoutRow(
                        icon = Icons.Rounded.Shield,
                        label = "Show Sync Status",
                        value = connectionHealth.label,
                        tone = when (connectionHealth) {
                            ConnectionHealth.HEALTHY -> BadgeTone.SUCCESS
                            ConnectionHealth.WEAK, ConnectionHealth.RECONNECTING -> BadgeTone.CAUTION
                            ConnectionHealth.RESYNC, ConnectionHealth.OFFLINE -> BadgeTone.ERROR
                        },
                    )
                    Spacer(Modifier.height(10.dp))
                    StatusReadoutRow(
                        icon = Icons.Rounded.VerifiedUser,
                        label = "Camera (QR & AR)",
                        value = formatPermission(settings.cameraPermission),
                        tone = if (settings.cameraPermission == "granted") BadgeTone.SUCCESS else BadgeTone.NEUTRAL,
                    )
                    Spacer(Modifier.height(10.dp))
                    StatusReadoutRow(
                        icon = Icons.Rounded.Contrast,
                        label = "Motion Sensors",
                        value = formatPermission(settings.motionPermission),
                        tone = if (settings.motionPermission == "granted") BadgeTone.SUCCESS else BadgeTone.NEUTRAL,
                    )
                    Spacer(Modifier.height(14.dp))
                    OptiButton(
                        text = "Check Cloud Connection",
                        onClick = onCheckCloudConnection,
                        variant = OptiButtonVariant.OUTLINE,
                        icon = Icons.Rounded.Refresh,
                        loading = isCheckingCloudHealth,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (cloudHealthStatus.isNotBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text(
                            text = cloudHealthStatus,
                            style = MaterialTheme.typography.bodySmall,
                            color = c.textSecondary,
                            modifier = Modifier.padding(horizontal = 12.dp)
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(
                        verticalAlignment = Alignment.Top,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(OptiCrowdRadius.Sm))
                            .background(c.surfaceMuted)
                            .padding(12.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.PrivacyTip,
                            contentDescription = null,
                            tint = c.textSecondary,
                            modifier = Modifier.size(16.dp),
                        )
                        Column {
                            Text(
                                text = "Privacy-First Session",
                                style = MaterialTheme.typography.labelMedium,
                                color = c.text,
                            )
                            Text(
                                text = "Event-scoped ID: $participantId. OptiCrowd never collects GPS location, raw coordinates, IMEI, MAC addresses, or permanent device fingerprints.",
                                style = MaterialTheme.typography.bodySmall,
                                color = c.textSecondary,
                            )
                        }
                    }
                }
            }

            // Support Controls
            item {
                BentoCard(
                    modifier = Modifier.fillMaxWidth(),
                    onClick = onOpenHelp,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(40.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(c.infoSoft),
                        ) {
                            Icon(Icons.Rounded.HelpOutline, contentDescription = null, tint = c.infoInk)
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Help Desk & Safety Notes",
                                style = MaterialTheme.typography.titleSmall,
                                color = c.text,
                            )
                            Text(
                                text = "FAQs, manual block fallback, and venue support",
                                style = MaterialTheme.typography.bodySmall,
                                color = c.textSecondary,
                            )
                        }
                        Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = c.textMuted)
                    }
                }
            }
        }
    }
}

@Composable
fun HelpDeskOverlay(
    onBack: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val faqs = listOf(
        "Why did my screen switch to dark blue (#09132B)?" to
            "For safety and visual consistency, OptiCrowd drops immediately to safe neutral standby whenever a show pauses, sync drifts, the 30-second lease expires, or the app moves to the background. Tap Reconnect & Resync when ready.",
        "Do I need an account or camera to join the light show?" to
            "No. Guest mode always works. If you skip camera permission or AR isn't supported on your device, choose the manual block fallback to keep participating.",
        "Are tickets, snacks, and QR passes real charges?" to
            "No. This is a prototype and all bookings, orders, payments, and pickup passes are completely simulated. No real charges are made.",
        "What about photosensitive viewers or battery saver?" to
            "Enable Reduced Motion or Low-Power Static Mode from Profile or the Light Show Ready Room. Both limit brightness/flicker and switch to calm static cues.",
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
            .windowInsetsPadding(WindowInsets.navigationBars),
    ) {
        SimpleBackHeader(
            title = "Help Desk",
            onBack = onBack,
        )
        HorizontalDivider(thickness = 1.dp, color = c.border)

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                BentoCard(
                    containerColor = c.errorSoft,
                    borderColor = c.error.copy(alpha = 0.28f),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        verticalAlignment = Alignment.Top,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.WarningAmber,
                            contentDescription = null,
                            tint = c.errorInk,
                            modifier = Modifier.size(22.dp),
                        )
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = "Emergency & Safety Notice",
                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                                color = c.errorInk,
                            )
                            Text(
                                text = "OptiCrowd is an entertainment experience app and is NOT a certified emergency or life-safety alerting system. In any emergency, contact venue staff immediately, proceed to the nearest signed exit, or call local emergency services.",
                                style = MaterialTheme.typography.bodySmall,
                                color = c.errorInk,
                            )
                        }
                    }
                }
            }

            item {
                Text(
                    text = "FREQUENTLY ASKED",
                    style = EyebrowStyle,
                    color = c.textMuted,
                    modifier = Modifier.padding(start = 4.dp, top = 4.dp),
                )
            }

            items(faqs) { (question, answer) ->
                BentoCard(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = question,
                        style = MaterialTheme.typography.titleSmall,
                        color = c.text,
                    )
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = answer,
                        style = MaterialTheme.typography.bodySmall,
                        color = c.textSecondary,
                    )
                }
            }

            item {
                BentoCard(
                    containerColor = c.surfaceMuted,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = "Need in-person help?",
                        style = MaterialTheme.typography.titleSmall,
                        color = c.text,
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = "Visit the Info & Accessibility Desk near Gate B / West Plaza. Look for the Help marker in the Explore → Map tab for step-free directions.",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.textSecondary,
                    )
                }
            }

            item {
                OptiButton(
                    text = "Back to Settings",
                    onClick = onBack,
                    variant = OptiButtonVariant.PRIMARY,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
private fun SettingsToggleRow(
    icon: ImageVector,
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onCheckedChange(!checked) }
            .padding(vertical = 10.dp),
    ) {
        Icon(icon, contentDescription = null, tint = c.textSecondary, modifier = Modifier.size(20.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium), color = c.text)
            Text(text = subtitle, style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = Color.White,
                checkedTrackColor = c.primary,
                uncheckedThumbColor = c.textMuted,
                uncheckedTrackColor = c.surfaceMuted,
                uncheckedBorderColor = c.borderStrong,
            ),
        )
    }
}

@Composable
private fun StatusReadoutRow(
    icon: ImageVector,
    label: String,
    value: String,
    tone: BadgeTone,
) {
    val c = OptiCrowdThemeTokens.colors
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Icon(icon, contentDescription = null, tint = c.textSecondary, modifier = Modifier.size(18.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            color = c.text,
            modifier = Modifier.weight(1f),
        )
        StatusBadge(label = value, tone = tone, showDot = tone != BadgeTone.NEUTRAL)
    }
}

private fun formatPermission(raw: String): String = when (raw) {
    "granted" -> "Allowed"
    "denied" -> "Off (Fallback Ready)"
    else -> "Ask When Needed"
}
