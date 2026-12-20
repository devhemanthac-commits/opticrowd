package com.opticrowd.mobile.ui.screens

import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.opticrowd.mobile.data.OrderRecord
import com.opticrowd.mobile.data.OrderStage
import com.opticrowd.mobile.data.RewardCoupon
import com.opticrowd.mobile.data.TicketRecord
import com.opticrowd.mobile.data.WalletSubTab
import com.opticrowd.mobile.ui.components.AlertBanner
import com.opticrowd.mobile.ui.components.BadgeTone
import com.opticrowd.mobile.ui.components.BentoCard
import com.opticrowd.mobile.ui.components.OptiButton
import com.opticrowd.mobile.ui.components.OptiButtonVariant
import com.opticrowd.mobile.ui.components.QrCodeCard
import com.opticrowd.mobile.ui.components.SegmentedTabs
import com.opticrowd.mobile.ui.components.SimpleBackHeader
import com.opticrowd.mobile.ui.components.StatusBadge
import com.opticrowd.mobile.ui.theme.EyebrowStyle
import com.opticrowd.mobile.ui.theme.OptiCrowdThemeTokens
import com.opticrowd.mobile.util.I18n

@Composable
fun WalletScreen(
    subTab: WalletSubTab,
    tickets: List<TicketRecord>,
    orders: List<OrderRecord>,
    coupons: List<RewardCoupon>,
    onSelectSubTab: (WalletSubTab) -> Unit,
    onOpenTicket: (String) -> Unit,
    onOpenOrderPass: (String) -> Unit,
    onCouponAction: (couponId: String, action: String) -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val locale = OptiCrowdThemeTokens.locale

    Column(modifier = Modifier.fillMaxSize()) {
        Box(modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
            SegmentedTabs(
                options = listOf(I18n.tr(locale, "tickets"), I18n.tr(locale, "orders"), I18n.tr(locale, "rewards")),
                selectedIndex = subTab.ordinal,
                onSelect = { onSelectSubTab(WalletSubTab.entries[it]) },
            )
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            when (subTab) {
                WalletSubTab.TICKETS -> {
                    items(tickets, key = { it.id }) { t ->
                        BentoCard(onClick = { onOpenTicket(t.id) }, modifier = Modifier.fillMaxWidth()) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                StatusBadge("ENTRY TICKET", BadgeTone.PRIMARY, showDot = true)
                                StatusBadge(t.status.uppercase(), BadgeTone.SUCCESS)
                            }
                            Spacer(Modifier.height(10.dp))
                            Text(t.eventTitle, style = MaterialTheme.typography.titleLarge, color = c.text)
                            Text("${t.venue} · ${t.dateLabel}", style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                            Spacer(Modifier.height(8.dp))
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text("${t.tierName} (x${t.quantity})", style = MaterialTheme.typography.labelMedium, color = c.textMuted)
                                Text("Show QR →", style = MaterialTheme.typography.labelLarge, color = c.primaryInk)
                            }
                        }
                    }
                }

                WalletSubTab.ORDERS -> {
                    items(orders, key = { it.id }) { o ->
                        val tone = when (o.status) {
                            OrderStage.READY -> BadgeTone.SUCCESS
                            OrderStage.PREPARING -> BadgeTone.CAUTION
                            OrderStage.COLLECTED -> BadgeTone.NEUTRAL
                            else -> BadgeTone.PRIMARY
                        }
                        BentoCard(onClick = { onOpenOrderPass(o.id) }, modifier = Modifier.fillMaxWidth()) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                StatusBadge("${o.code}", BadgeTone.INFO)
                                StatusBadge(o.status.name.lowercase().replaceFirstChar { it.uppercase() }, tone, showDot = o.status == OrderStage.READY)
                            }
                            Spacer(Modifier.height(10.dp))
                            Text(o.stall, style = MaterialTheme.typography.titleMedium, color = c.text)
                            Text("Pickup ${o.slotLabel} · ${o.items.sumOf { it.quantity }} items", style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                            Spacer(Modifier.height(10.dp))
                            OrderTimelineBar(o.status)
                            Spacer(Modifier.height(10.dp))
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(I18n.formatCurrency(o.total, locale), style = MaterialTheme.typography.titleSmall, color = c.text)
                                Text("Open pickup pass →", style = MaterialTheme.typography.labelLarge, color = c.primaryInk)
                            }
                        }
                    }
                }

                WalletSubTab.REWARDS -> {
                    item {
                        AlertBanner("Zero auto-redemption. Present sponsor or perk offers manually.", BadgeTone.INFO)
                    }
                    items(coupons, key = { it.id }) { cp ->
                        BentoCard(
                            containerColor = if (cp.kind == "benefit") c.primarySoft else c.surface,
                            borderColor = if (cp.kind == "benefit") Color.Transparent else c.border,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                StatusBadge(
                                    label = if (cp.kind == "sponsor") "SPONSORED · ${cp.sponsor}" else cp.sponsor.uppercase(),
                                    tone = if (cp.kind == "sponsor") BadgeTone.INFO else BadgeTone.PRIMARY,
                                )
                                StatusBadge(
                                    label = cp.status.replaceFirstChar { it.uppercase() },
                                    tone = when (cp.status) {
                                        "saved" -> BadgeTone.SUCCESS
                                        "redeemed" -> BadgeTone.NEUTRAL
                                        else -> BadgeTone.CAUTION
                                    },
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            Text(cp.title, style = MaterialTheme.typography.titleMedium, color = c.text)
                            Text(cp.offer, style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                            Text("Expires ${cp.expires} · Code: ${cp.code}", style = MaterialTheme.typography.labelSmall, color = c.textMuted)
                            Spacer(Modifier.height(10.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (cp.status != "redeemed") {
                                    OptiButton(
                                        text = if (cp.status == "saved") "Saved" else "Save",
                                        variant = OptiButtonVariant.OUTLINE,
                                        minHeight = 44.dp,
                                        onClick = { onCouponAction(cp.id, "save") },
                                        modifier = Modifier.weight(1f),
                                    )
                                    OptiButton(
                                        text = "Redeem",
                                        minHeight = 44.dp,
                                        onClick = { onCouponAction(cp.id, "redeem") },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }
                    }
                }
            }
            item { Spacer(Modifier.height(84.dp)) }
        }
    }
}

@Composable
private fun OrderTimelineBar(status: OrderStage) {
    val c = OptiCrowdThemeTokens.colors
    val steps = listOf(OrderStage.RESERVED, OrderStage.PREPARING, OrderStage.READY, OrderStage.COLLECTED)
    val curIdx = steps.indexOf(status).coerceAtLeast(0)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
            steps.forEachIndexed { idx, _ ->
                Box(
                    Modifier
                        .weight(1f)
                        .height(5.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(if (idx <= curIdx) c.success else c.surfaceMuted)
                )
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            listOf("Reserved", "Preparing", "Ready", "Collected").forEach { lbl ->
                Text(lbl, style = MaterialTheme.typography.labelSmall, color = c.textMuted)
            }
        }
    }
}

@Composable
fun TicketDetailOverlay(ticket: TicketRecord, onBack: () -> Unit) {
    val c = OptiCrowdThemeTokens.colors
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
    ) {
        SimpleBackHeader("Entry Ticket", onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            QrCodeCard(
                content = ticket.code,
                codeLabel = ticket.code,
                caption = "Entry pass · Scan at Gate A",
            )
            BentoCard(modifier = Modifier.fillMaxWidth()) {
                Text("DETAILS", style = EyebrowStyle, color = c.textMuted)
                Spacer(Modifier.height(6.dp))
                Text(ticket.eventTitle, style = MaterialTheme.typography.titleLarge, color = c.text)
                Text("${ticket.venue} · ${ticket.dateLabel}", style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                HorizontalDivider(color = c.border, modifier = Modifier.padding(vertical = 10.dp))
                Text("Zone: ${ticket.zone}", style = MaterialTheme.typography.bodyMedium, color = c.text)
                Text("Tier: ${ticket.tierName} (x${ticket.quantity})", style = MaterialTheme.typography.bodyMedium, color = c.text)
            }
        }
    }
}

@Composable
fun PickupPassOverlay(
    order: OrderRecord,
    onBack: () -> Unit,
    onMarkCollected: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
    ) {
        SimpleBackHeader("Pickup Pass", onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {

            QrCodeCard(
                content = order.token,
                codeLabel = order.token,
                caption = "${order.stall} · ${order.slotLabel}",
                size = 220.dp,
            )
            BentoCard(modifier = Modifier.fillMaxWidth()) {
                OrderTimelineBar(order.status)
                HorizontalDivider(color = c.border, modifier = Modifier.padding(vertical = 12.dp))
                order.items.forEach { line ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("${line.quantity}× ${line.name} (${line.variant})", style = MaterialTheme.typography.bodySmall, color = c.text, modifier = Modifier.weight(1f))
                    }
                }
            }
            if (order.status != OrderStage.COLLECTED) {
                OptiButton("Mark Collected", onClick = onMarkCollected, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}
