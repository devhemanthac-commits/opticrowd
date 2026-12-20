package com.opticrowd.mobile.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Accessible
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.opticrowd.mobile.data.ExploreSubTab
import com.opticrowd.mobile.data.MockData
import com.opticrowd.mobile.data.TicketRecord
import com.opticrowd.mobile.data.VenuePOI
import com.opticrowd.mobile.ui.components.AlertBanner
import com.opticrowd.mobile.ui.components.BadgeTone
import com.opticrowd.mobile.ui.components.BentoCard
import com.opticrowd.mobile.ui.components.OptiButton
import com.opticrowd.mobile.ui.components.OptiButtonVariant
import com.opticrowd.mobile.ui.components.QrCodeCard
import com.opticrowd.mobile.ui.components.ScheduleRow
import com.opticrowd.mobile.ui.components.SegmentedTabs
import com.opticrowd.mobile.ui.components.SimpleBackHeader
import com.opticrowd.mobile.ui.components.StatusBadge
import com.opticrowd.mobile.ui.theme.EyebrowStyle
import com.opticrowd.mobile.ui.theme.OptiCrowdRadius
import com.opticrowd.mobile.ui.theme.OptiCrowdThemeTokens
import com.opticrowd.mobile.util.I18n
import kotlin.math.roundToInt

@Composable
fun ExploreScreen(
    subTab: ExploreSubTab,
    savedEventIds: Set<String>,
    savedScheduleIds: Set<String>,
    onSelectSubTab: (ExploreSubTab) -> Unit,
    onOpenEventDetail: (String) -> Unit,
    onToggleSaveEvent: (String) -> Unit,
    onToggleSaveSchedule: (String) -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val locale = OptiCrowdThemeTokens.locale
    var search by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf("All") }
    var category by remember { mutableStateOf("All") }
    var selectedPoiId by remember { mutableStateOf(MockData.VENUE_POIS.first().id) }

    Column(modifier = Modifier.fillMaxSize()) {
        Box(modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
            SegmentedTabs(
                options = listOf("Events", "Schedule", "Map"),
                selectedIndex = subTab.ordinal,
                onSelect = { onSelectSubTab(ExploreSubTab.entries[it]) },
            )
        }

        when (subTab) {
            ExploreSubTab.EVENTS -> {
                val filtered = MockData.EVENTS.filter { ev ->
                    val matchesSearch = search.isBlank() ||
                        ev.title.contains(search, ignoreCase = true) ||
                        ev.venue.contains(search, ignoreCase = true)
                    val matchesFilter = when (filter) {
                        "Saved" -> ev.id in savedEventIds
                        "Upcoming" -> ev.status != "sold-out"
                        else -> true
                    }
                    val matchesCategory = category == "All" || ev.category == category
                    matchesSearch && matchesFilter && matchesCategory
                }

                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item {
                        OutlinedTextField(
                            value = search,
                            onValueChange = { search = it },
                            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                            placeholder = { Text("Search events or venues") },
                            singleLine = true,
                            shape = RoundedCornerShape(16.dp),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    item {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                        ) {
                            listOf("All", "Upcoming", "Saved").forEach { f ->
                                FilterChip(selected = filter == f, onClick = { filter = f }, label = { Text(f) })
                            }
                            listOf("Light Show", "Music", "Family").forEach { cat ->
                                val active = category == cat
                                FilterChip(
                                    selected = active,
                                    onClick = { category = if (active) "All" else cat },
                                    label = { Text(cat) },
                                )
                            }
                        }
                    }
                    items(filtered, key = { it.id }) { ev ->
                        val saved = ev.id in savedEventIds
                        BentoCard(
                            onClick = { onOpenEventDetail(ev.id) },
                            padding = PaddingValues(0.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Box(modifier = Modifier.fillMaxWidth().height(160.dp)) {
                                Image(
                                    painter = painterResource(ev.imageRes),
                                    contentDescription = ev.title,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.fillMaxSize(),
                                )
                                IconButton(
                                    onClick = { onToggleSaveEvent(ev.id) },
                                    modifier = Modifier
                                        .align(Alignment.TopEnd)
                                        .padding(10.dp)
                                        .clip(CircleShape)
                                        .background(Color(0xAA100B11)),
                                ) {
                                    Icon(
                                        imageVector = if (saved) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                                        contentDescription = "Save event",
                                        tint = if (saved) Color(0xFFFBBF49) else Color.White,
                                    )
                                }
                                StatusBadge(
                                    label = when (ev.status) {
                                        "low" -> "Low stock"
                                        "sold-out" -> "Sold out"
                                        else -> ev.category
                                    },
                                    tone = when (ev.status) {
                                        "low" -> BadgeTone.CAUTION
                                        "sold-out" -> BadgeTone.ERROR
                                        else -> BadgeTone.PRIMARY
                                    },
                                    modifier = Modifier.align(Alignment.BottomStart).padding(12.dp),
                                )
                            }
                            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(ev.title, style = MaterialTheme.typography.titleLarge, color = c.text)
                                Text("${ev.venue} · ${ev.dateLabel} · ${ev.startTime}", style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                                Spacer(Modifier.height(4.dp))
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        "From ${I18n.formatCurrency(ev.priceFrom, locale)}",
                                        style = MaterialTheme.typography.titleSmall,
                                        color = c.primaryInk,
                                    )
                                    Text("View details →", style = MaterialTheme.typography.labelMedium, color = c.textMuted)
                                }
                            }
                        }
                    }
                    item { Spacer(Modifier.height(84.dp)) }
                }
            }

            ExploreSubTab.SCHEDULE -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item {
                        BentoCard(modifier = Modifier.fillMaxWidth()) {
                            Text("SOLSTICE PULSE TIMELINE", style = EyebrowStyle, color = c.textMuted)
                            Spacer(Modifier.height(6.dp))
                            MockData.SCHEDULE_ITEMS.forEachIndexed { idx, item ->
                                if (idx > 0) HorizontalDivider(color = c.border)
                                ScheduleRow(
                                    item = item,
                                    saved = item.id in savedScheduleIds,
                                    onToggleSave = { onToggleSaveSchedule(item.id) },
                                )
                            }
                        }
                    }
                    item {
                        AlertBanner("Saved schedule reminders also check snack pickup slots for conflicts.", BadgeTone.INFO)
                    }
                    item { Spacer(Modifier.height(84.dp)) }
                }
            }

            ExploreSubTab.MAP -> {
                val selectedPoi = MockData.VENUE_POIS.firstOrNull { it.id == selectedPoiId } ?: MockData.VENUE_POIS.first()
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item {
                        VenueMapCanvas(
                            pois = MockData.VENUE_POIS,
                            selectedId = selectedPoiId,
                            onSelect = { selectedPoiId = it },
                        )
                    }
                    item {
                        BentoCard(containerColor = c.primarySoft, borderColor = Color.Transparent, modifier = Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                StatusBadge("${selectedPoi.zone} · ${selectedPoi.walkMinutes} min walk", BadgeTone.PRIMARY)
                                if (selectedPoi.accessible) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Icon(Icons.Rounded.Accessible, contentDescription = "Accessible", tint = c.successInk, modifier = Modifier.size(16.dp))
                                        Text("Step-free", style = MaterialTheme.typography.labelSmall, color = c.successInk)
                                    }
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                            Text(selectedPoi.name, style = MaterialTheme.typography.titleLarge, color = c.text)
                            Spacer(Modifier.height(4.dp))
                            Text(selectedPoi.directions, style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                        }
                    }
                    item { Text("ACCESSIBLE DIRECTORY", style = EyebrowStyle, color = c.textMuted, modifier = Modifier.padding(top = 4.dp)) }
                    items(MockData.VENUE_POIS, key = { it.id }) { poi ->
                        val active = poi.id == selectedPoiId
                        BentoCard(
                            containerColor = if (active) c.surfaceElevated else c.surface,
                            borderColor = if (active) c.primary else c.border,
                            onClick = { selectedPoiId = poi.id },
                            padding = PaddingValues(14.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(poi.name, style = MaterialTheme.typography.titleSmall, color = c.text)
                                    Text("${poi.zone} · ${poi.kind.replaceFirstChar { it.uppercase() }}", style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                                }
                                StatusBadge("${poi.walkMinutes} min", if (active) BadgeTone.PRIMARY else BadgeTone.NEUTRAL)
                            }
                        }
                    }
                    item { Spacer(Modifier.height(84.dp)) }
                }
            }
        }
    }
}

@Composable
private fun VenueMapCanvas(
    pois: List<VenuePOI>,
    selectedId: String,
    onSelect: (String) -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(260.dp)
            .clip(RoundedCornerShape(OptiCrowdRadius.Lg))
            .background(c.surfaceMuted)
            .border(1.dp, c.border, RoundedCornerShape(OptiCrowdRadius.Lg)),
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            // Subtle architectural walkways & bowl zone
            drawRoundRect(
                color = c.surface,
                topLeft = Offset(size.width * 0.08f, size.height * 0.08f),
                size = Size(size.width * 0.84f, size.height * 0.84f),
                cornerRadius = CornerRadius(48f, 48f),
            )
            drawCircle(
                color = c.primary.copy(alpha = 0.09f),
                radius = size.minDimension * 0.25f,
                center = Offset(size.width * 0.50f, size.height * 0.22f),
            )
            // Main north-south spine
            drawLine(
                color = c.borderStrong,
                start = Offset(size.width * 0.50f, size.height * 0.22f),
                end = Offset(size.width * 0.50f, size.height * 0.88f),
                strokeWidth = 6f,
            )
            // Cross walkway
            drawLine(
                color = c.borderStrong,
                start = Offset(size.width * 0.22f, size.height * 0.44f),
                end = Offset(size.width * 0.82f, size.height * 0.62f),
                strokeWidth = 4f,
            )
        }

        androidx.compose.foundation.layout.BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
            val wPx = constraints.maxWidth.toFloat()
            val hPx = constraints.maxHeight.toFloat()
            pois.forEach { poi ->
                val selected = poi.id == selectedId
                val pinColor = when (poi.kind) {
                    "stage" -> c.primary
                    "snacks" -> c.accent
                    "merch" -> Color(0xFF7B4FD6)
                    "help" -> c.error
                    "washroom" -> Color(0xFF2B7A9E)
                    else -> c.success
                }
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .offset {
                            IntOffset(
                                x = ((poi.x / 100f) * wPx - 18.dp.toPx()).roundToInt(),
                                y = ((poi.y / 100f) * hPx - 18.dp.toPx()).roundToInt(),
                            )
                        }
                        .size(if (selected) 36.dp else 28.dp)
                        .clip(CircleShape)
                        .background(pinColor)
                        .border(if (selected) 3.dp else 2.dp, Color.White, CircleShape)
                        .clickable { onSelect(poi.id) },
                ) {
                    Text(
                        text = poi.kind.take(1).uppercase(),
                        color = Color.White,
                        style = MaterialTheme.typography.labelSmall,
                    )
                }
            }
        }
    }
}

@Composable
fun EventDetailOverlay(
    eventId: String,
    onBack: () -> Unit,
    onBookTickets: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val locale = OptiCrowdThemeTokens.locale
    val ev = MockData.EVENTS.firstOrNull { it.id == eventId } ?: MockData.EVENTS.first()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
    ) {
        SimpleBackHeader(ev.title, onBack)
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Image(
                painter = painterResource(ev.imageRes),
                contentDescription = ev.title,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxWidth().height(210.dp).clip(RoundedCornerShape(OptiCrowdRadius.Lg)),
            )
            StatusBadge("${ev.dateLabel} · ${ev.startTime} · ${ev.venue}", BadgeTone.PRIMARY)
            Text(ev.title, style = MaterialTheme.typography.headlineLarge, color = c.text)
            Text(ev.description, style = MaterialTheme.typography.bodyMedium, color = c.textSecondary)

            BentoCard(modifier = Modifier.fillMaxWidth()) {
                Text("PROGRAMME", style = EyebrowStyle, color = c.textMuted)
                Spacer(Modifier.height(8.dp))
                ev.programme.forEachIndexed { idx, p ->
                    if (idx > 0) HorizontalDivider(color = c.border, modifier = Modifier.padding(vertical = 8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(p.time, style = MaterialTheme.typography.titleSmall, color = c.primaryInk)
                        Column {
                            Text(p.title, style = MaterialTheme.typography.titleSmall, color = c.text)
                            Text(p.stage, style = MaterialTheme.typography.bodySmall, color = c.textMuted)
                        }
                    }
                }
            }

            BentoCard(containerColor = c.successSoft, borderColor = Color.Transparent, modifier = Modifier.fillMaxWidth()) {
                Text("ACCESSIBILITY", style = EyebrowStyle, color = c.successInk)
                Spacer(Modifier.height(6.dp))
                ev.accessibility.forEach { line ->
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(vertical = 2.dp)) {
                        Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = c.successInk, modifier = Modifier.size(16.dp))
                        Text(line, style = MaterialTheme.typography.bodySmall, color = c.text)
                    }
                }
            }
        }
        Box(modifier = Modifier.fillMaxWidth().background(c.surface).padding(16.dp)) {
            OptiButton(
                text = if (ev.status == "sold-out") "Sold Out" else "Book Tickets · From ${I18n.formatCurrency(ev.priceFrom, locale)}",
                enabled = ev.status != "sold-out",
                onClick = onBookTickets,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
fun BookingOverlay(
    eventId: String,
    onBack: () -> Unit,
    onConfirmBooking: (tierId: String, quantity: Int) -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val locale = OptiCrowdThemeTokens.locale
    val ev = MockData.EVENTS.firstOrNull { it.id == eventId } ?: MockData.EVENTS.first()
    var selectedTierId by remember { mutableStateOf(ev.ticketTiers.first().id) }
    var quantity by remember { mutableIntStateOf(1) }
    val tier = ev.ticketTiers.firstOrNull { it.id == selectedTierId } ?: ev.ticketTiers.first()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
    ) {
        SimpleBackHeader("Book Tickets", onBack)
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(ev.title, style = MaterialTheme.typography.headlineMedium, color = c.text)
            ev.ticketTiers.forEach { t ->
                val active = t.id == selectedTierId
                BentoCard(
                    containerColor = if (active) c.primarySoft else c.surface,
                    borderColor = if (active) c.primary else c.border,
                    onClick = { if (t.remaining > 0) selectedTierId = t.id },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(t.name, style = MaterialTheme.typography.titleMedium, color = c.text)
                        Text(I18n.formatCurrency(t.price, locale), style = MaterialTheme.typography.titleMedium, color = c.primaryInk)
                    }
                    Text(t.perks, style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                    Text("${t.remaining} remaining", style = MaterialTheme.typography.labelSmall, color = c.textMuted)
                }
            }

            BentoCard(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Quantity", style = MaterialTheme.typography.titleMedium, color = c.text)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        IconButton(onClick = { if (quantity > 1) quantity-- }) {
                            Icon(Icons.Rounded.Remove, contentDescription = "Decrease")
                        }
                        Text("$quantity", style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold), color = c.text)
                        IconButton(onClick = { if (quantity < 6) quantity++ }) {
                            Icon(Icons.Rounded.Add, contentDescription = "Increase")
                        }
                    }
                }
            }
        }
        Box(modifier = Modifier.fillMaxWidth().background(c.surface).padding(16.dp)) {
            OptiButton(
                text = "Confirm Booking · ${I18n.formatCurrency(tier.price * quantity, locale)}",
                variant = OptiButtonVariant.GRADIENT,
                onClick = { onConfirmBooking(selectedTierId, quantity) },
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
fun BookingConfirmOverlay(
    ticket: TicketRecord,
    onDone: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        StatusBadge("BOOKING CONFIRMED", BadgeTone.SUCCESS, showDot = true)
        Text("Ticket saved to Wallet", style = MaterialTheme.typography.headlineLarge, color = c.text)
        QrCodeCard(
            content = ticket.code,
            codeLabel = ticket.code,
            caption = "${ticket.eventTitle} · ${ticket.tierName} (x${ticket.quantity})",
        )
        OptiButton("View in Wallet", onClick = onDone, modifier = Modifier.fillMaxWidth())
    }
}
