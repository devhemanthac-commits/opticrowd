package com.opticrowd.mobile.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.ShoppingBag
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.opticrowd.mobile.data.CartEntry
import com.opticrowd.mobile.data.MockData
import com.opticrowd.mobile.data.ShopSubTab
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
fun ShopScreen(
    subTab: ShopSubTab,
    cartCount: Int,
    cartTotal: Double,
    onSelectSubTab: (ShopSubTab) -> Unit,
    onOpenProduct: (String) -> Unit,
    onOpenCart: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val locale = OptiCrowdThemeTokens.locale
    var search by remember { mutableStateOf("") }
    var category by remember { mutableStateOf("All") }

    val kindFilter = if (subTab == ShopSubTab.SNACKS) "snacks" else "merch"
    val baseProducts = MockData.PRODUCTS.filter { it.kind == kindFilter }
    val categories = listOf("All") + baseProducts.map { it.category }.distinct()
    val filtered = baseProducts.filter { p ->
        val matchesCat = category == "All" || p.category == category
        val matchesSearch = search.isBlank() || p.name.contains(search, ignoreCase = true)
        matchesCat && matchesSearch
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            Box(modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
                SegmentedTabs(
                    options = listOf(I18n.tr(locale, "snacksDrinks"), I18n.tr(locale, "merchandise")),
                    selectedIndex = subTab.ordinal,
                    onSelect = {
                        category = "All"
                        onSelectSubTab(ShopSubTab.entries[it])
                    },
                )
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
                        placeholder = { Text("Search ${if (kindFilter == "snacks") "snacks & drinks" else "merch"}") },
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
                        categories.forEach { cat ->
                            FilterChip(selected = category == cat, onClick = { category = cat }, label = { Text(cat) })
                        }
                    }
                }
                items(filtered, key = { it.id }) { p ->
                    BentoCard(
                        onClick = { onOpenProduct(p.id) },
                        padding = PaddingValues(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Image(
                                painter = painterResource(p.imageRes),
                                contentDescription = p.name,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.size(92.dp).clip(RoundedCornerShape(16.dp)),
                            )
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                StatusBadge(
                                    label = when (p.stock) {
                                        "low-stock" -> "Low stock"
                                        "sold-out" -> "Sold out"
                                        else -> "In stock"
                                    },
                                    tone = when (p.stock) {
                                        "low-stock" -> BadgeTone.CAUTION
                                        "sold-out" -> BadgeTone.ERROR
                                        else -> BadgeTone.SUCCESS
                                    },
                                )
                                Text(p.name, style = MaterialTheme.typography.titleMedium, color = c.text)
                                Text(p.stall, style = MaterialTheme.typography.bodySmall, color = c.textMuted)
                                Text(
                                    I18n.formatCurrency(p.price, locale),
                                    style = MaterialTheme.typography.titleSmall,
                                    color = c.primaryInk,
                                )
                            }
                        }
                    }
                }
                item { Spacer(Modifier.height(if (cartCount > 0) 144.dp else 84.dp)) }
            }
        }

        // Persistent floating CartBar
        if (cartCount > 0) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 14.dp)
                    .clip(RoundedCornerShape(20.dp))
                    .background(c.ctaBg)
                    .clickable(onClick = onOpenCart)
                    .padding(horizontal = 18.dp, vertical = 14.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Icon(Icons.Rounded.ShoppingBag, contentDescription = null, tint = c.ctaText)
                    Text("$cartCount item${if (cartCount == 1) "" else "s"} in cart", style = MaterialTheme.typography.labelLarge, color = c.ctaText)
                }
                Text(
                    "${I18n.tr(locale, "viewCart")} · ${I18n.formatCurrency(cartTotal, locale)}",
                    style = MaterialTheme.typography.labelLarge,
                    color = c.ctaText,
                )
            }
        }
    }
}

@Composable
fun ProductDetailOverlay(
    productId: String,
    onBack: () -> Unit,
    onAddToCart: (variantId: String, quantity: Int) -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val locale = OptiCrowdThemeTokens.locale
    val p = MockData.PRODUCTS.firstOrNull { it.id == productId } ?: MockData.PRODUCTS.first()
    var selectedVariantId by remember { mutableStateOf(p.variants.firstOrNull { it.inStock }?.id ?: p.variants.first().id) }
    var quantity by remember { mutableIntStateOf(1) }
    val selectedVariant = p.variants.firstOrNull { it.id == selectedVariantId } ?: p.variants.first()
    val unitPrice = p.price + selectedVariant.priceDelta

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
    ) {
        SimpleBackHeader(p.name, onBack)
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Image(
                painter = painterResource(p.imageRes),
                contentDescription = p.name,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxWidth().height(230.dp).clip(RoundedCornerShape(OptiCrowdRadius.Lg)),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatusBadge(p.stall, BadgeTone.INFO)
                if (p.prepTime != null) StatusBadge("Prep ${p.prepTime}", BadgeTone.NEUTRAL)
            }
            Text(p.name, style = MaterialTheme.typography.headlineMedium, color = c.text)
            Text(p.description, style = MaterialTheme.typography.bodyMedium, color = c.textSecondary)

            Text("OPTIONS", style = EyebrowStyle, color = c.textMuted)
            p.variants.forEach { v ->
                val active = v.id == selectedVariantId
                BentoCard(
                    containerColor = if (active) c.primarySoft else c.surface,
                    borderColor = if (active) c.primary else c.border,
                    onClick = { if (v.inStock) selectedVariantId = v.id },
                    padding = PaddingValues(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(v.label, style = MaterialTheme.typography.titleSmall, color = if (v.inStock) c.text else c.textMuted)
                        Text(
                            if (!v.inStock) "Sold out"
                            else if (v.priceDelta > 0) "+${I18n.formatCurrency(v.priceDelta, locale)}"
                            else "Included",
                            style = MaterialTheme.typography.labelMedium,
                            color = if (v.inStock) c.primaryInk else c.errorInk,
                        )
                    }
                }
            }

            if (p.ingredients != null || p.allergens.isNotEmpty()) {
                BentoCard(containerColor = c.surfaceMuted, modifier = Modifier.fillMaxWidth()) {
                    Text("INGREDIENTS & ALLERGENS", style = EyebrowStyle, color = c.textMuted)
                    if (p.ingredients != null) {
                        Spacer(Modifier.height(6.dp))
                        Text(p.ingredients, style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                    }
                    if (p.allergens.isNotEmpty()) {
                        Spacer(Modifier.height(6.dp))
                        Text("Allergens: ${p.allergens.joinToString(", ")}", style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium), color = c.cautionInk)
                    }
                }
            }

            BentoCard(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Quantity", style = MaterialTheme.typography.titleMedium, color = c.text)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = { if (quantity > 1) quantity-- }) { Icon(Icons.Rounded.Remove, "Decrease") }
                        Text("$quantity", style = MaterialTheme.typography.titleLarge, color = c.text, modifier = Modifier.padding(horizontal = 8.dp))
                        IconButton(onClick = { if (quantity < 8) quantity++ }) { Icon(Icons.Rounded.Add, "Increase") }
                    }
                }
            }
        }
        Box(modifier = Modifier.fillMaxWidth().background(c.surface).padding(16.dp)) {
            OptiButton(
                text = if (p.stock == "sold-out" || !selectedVariant.inStock) "Sold Out"
                else "Add to Cart · ${I18n.formatCurrency(unitPrice * quantity, locale)}",
                enabled = p.stock != "sold-out" && selectedVariant.inStock,
                onClick = { onAddToCart(selectedVariantId, quantity) },
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
fun CartOverlay(
    cart: List<CartEntry>,
    cartTotal: Double,
    onBack: () -> Unit,
    onUpdateQuantity: (productId: String, variantId: String, delta: Int) -> Unit,
    onChoosePickupSlot: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val locale = OptiCrowdThemeTokens.locale

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
    ) {
        SimpleBackHeader("Your Cart", onBack)
        if (cart.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("Your cart is empty.", style = MaterialTheme.typography.titleMedium, color = c.textMuted)
            }
            return@Column
        }
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            cart.forEach { entry ->
                val p = MockData.PRODUCTS.first { it.id == entry.productId }
                val v = p.variants.firstOrNull { it.id == entry.variantId } ?: p.variants.first()
                BentoCard(modifier = Modifier.fillMaxWidth(), padding = PaddingValues(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Image(
                            painter = painterResource(p.imageRes),
                            contentDescription = p.name,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.size(64.dp).clip(RoundedCornerShape(12.dp)),
                        )
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(p.name, style = MaterialTheme.typography.titleSmall, color = c.text)
                            Text(v.label, style = MaterialTheme.typography.bodySmall, color = c.textMuted)
                            Text(I18n.formatCurrency((p.price + v.priceDelta) * entry.quantity, locale), style = MaterialTheme.typography.labelLarge, color = c.primaryInk)
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(onClick = { onUpdateQuantity(entry.productId, entry.variantId, -1) }) { Icon(Icons.Rounded.Remove, "Decrease") }
                            Text("${entry.quantity}", style = MaterialTheme.typography.titleSmall, color = c.text)
                            IconButton(onClick = { onUpdateQuantity(entry.productId, entry.variantId, +1) }) { Icon(Icons.Rounded.Add, "Increase") }
                        }
                    }
                }
            }
        }
        Column(modifier = Modifier.fillMaxWidth().background(c.surface).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Subtotal", style = MaterialTheme.typography.titleMedium, color = c.textSecondary)
                Text(I18n.formatCurrency(cartTotal, locale), style = MaterialTheme.typography.titleLarge, color = c.text)
            }
            OptiButton("Choose Pickup Slot", onClick = onChoosePickupSlot, modifier = Modifier.fillMaxWidth())
        }
    }
}

@Composable
fun PickupSlotOverlay(
    selectedSlotId: String?,
    savedScheduleIds: Set<String>,
    onBack: () -> Unit,
    onSelectSlot: (String) -> Unit,
    onContinueCheckout: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val selectedSlot = MockData.PICKUP_SLOTS.firstOrNull { it.id == selectedSlotId }
    val conflictSchedule = selectedSlot?.conflictsWithScheduleId?.let { cid ->
        if (cid in savedScheduleIds) MockData.SCHEDULE_ITEMS.firstOrNull { it.id == cid } else null
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
    ) {
        SimpleBackHeader("Pickup Slot", onBack)
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Pick a window that avoids your saved shows.", style = MaterialTheme.typography.bodyMedium, color = c.textSecondary)
            if (conflictSchedule != null) {
                AlertBanner(
                    "Schedule conflict: '${conflictSchedule.title}' (${conflictSchedule.time}) overlaps this pickup window. Consider 20:40 – 20:55 or 21:45 – 22:00 instead.",
                    BadgeTone.CAUTION,
                )
            }
            MockData.PICKUP_SLOTS.forEach { slot ->
                val active = slot.id == selectedSlotId
                val isSoldOut = slot.status == "sold-out"
                val hasConflict = slot.conflictsWithScheduleId != null && slot.conflictsWithScheduleId in savedScheduleIds
                BentoCard(
                    containerColor = if (active) c.primarySoft else c.surface,
                    borderColor = when {
                        active && hasConflict -> c.caution
                        active -> c.primary
                        else -> c.border
                    },
                    onClick = { if (!isSoldOut) onSelectSlot(slot.id) },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column {
                            Text(slot.label, style = MaterialTheme.typography.titleMedium, color = if (isSoldOut) c.textMuted else c.text)
                            Text(slot.stall, style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                        }
                        StatusBadge(
                            label = when {
                                isSoldOut -> "Full"
                                hasConflict -> "Conflicts"
                                slot.status == "filling" -> "Filling fast"
                                else -> "Available"
                            },
                            tone = when {
                                isSoldOut -> BadgeTone.ERROR
                                hasConflict || slot.status == "filling" -> BadgeTone.CAUTION
                                else -> BadgeTone.SUCCESS
                            },
                        )
                    }
                }
            }
        }
        Box(modifier = Modifier.fillMaxWidth().background(c.surface).padding(16.dp)) {
            OptiButton(
                text = "Continue to Checkout",
                enabled = selectedSlot != null && selectedSlot.status != "sold-out",
                onClick = onContinueCheckout,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
fun CheckoutOverlay(
    cartTotal: Double,
    selectedSlotId: String?,
    onBack: () -> Unit,
    onPlaceOrder: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val locale = OptiCrowdThemeTokens.locale
    val slot = MockData.PICKUP_SLOTS.firstOrNull { it.id == selectedSlotId } ?: MockData.PICKUP_SLOTS[1]

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
    ) {
        SimpleBackHeader("Checkout", onBack)
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            BentoCard(modifier = Modifier.fillMaxWidth()) {
                Text("ORDER SUMMARY", style = EyebrowStyle, color = c.textMuted)
                Spacer(Modifier.height(8.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("Pickup window", style = MaterialTheme.typography.bodyMedium, color = c.textSecondary)
                    Text(slot.label, style = MaterialTheme.typography.titleSmall, color = c.text)
                }
                HorizontalDivider(color = c.border, modifier = Modifier.padding(vertical = 10.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("Total", style = MaterialTheme.typography.titleMedium, color = c.text)
                    Text(I18n.formatCurrency(cartTotal, locale), style = MaterialTheme.typography.titleLarge, color = c.primaryInk)
                }
            }
        }
        Box(modifier = Modifier.fillMaxWidth().background(c.surface).padding(16.dp)) {
            OptiButton(
                text = "Place Order · ${I18n.formatCurrency(cartTotal, locale)}",
                variant = OptiButtonVariant.GRADIENT,
                onClick = onPlaceOrder,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}
