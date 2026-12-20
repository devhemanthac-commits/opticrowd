package com.opticrowd.mobile.ui.state

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.opticrowd.mobile.core.bridge.CoreDemoBridge
import com.opticrowd.mobile.data.Announcement
import com.opticrowd.mobile.data.AppSettings
import com.opticrowd.mobile.data.CartEntry
import com.opticrowd.mobile.data.ConnectionHealth
import com.opticrowd.mobile.data.EventSummary
import com.opticrowd.mobile.data.ExploreSubTab
import com.opticrowd.mobile.data.LightShowStage
import com.opticrowd.mobile.data.LocaleCode
import com.opticrowd.mobile.data.MockData
import com.opticrowd.mobile.data.OrderLineItem
import com.opticrowd.mobile.data.OrderRecord
import com.opticrowd.mobile.data.OrderStage
import com.opticrowd.mobile.data.OverlayRoute
import com.opticrowd.mobile.data.PowerMode
import com.opticrowd.mobile.data.RewardCoupon
import com.opticrowd.mobile.data.ShopSubTab
import com.opticrowd.mobile.data.TabId
import com.opticrowd.mobile.data.TextScaleMode
import com.opticrowd.mobile.data.ThemePreference
import com.opticrowd.mobile.data.TicketRecord
import com.opticrowd.mobile.data.ToastMessage
import com.opticrowd.mobile.data.UserProfile
import com.opticrowd.mobile.data.WalletSubTab
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.abs

data class AppUiState(
    val themePreference: ThemePreference = ThemePreference.NIGHT,
    val activeTab: TabId = TabId.HOME,
    val exploreSubTab: ExploreSubTab = ExploreSubTab.EVENTS,
    val shopSubTab: ShopSubTab = ShopSubTab.SNACKS,
    val walletSubTab: WalletSubTab = WalletSubTab.TICKETS,
    val overlayStack: List<OverlayRoute> = emptyList(),
    val activeEventId: String = MockData.EVENTS.first().id,
    val user: UserProfile = UserProfile(),
    val settings: AppSettings = AppSettings(),
    val participantId: String = CoreDemoBridge.generateEventScopedParticipantId(),
    val savedEventIds: Set<String> = setOf("evt-solstice"),
    val savedScheduleIds: Set<String> = setOf("sch-2"),
    val announcements: List<Announcement> = MockData.INITIAL_ANNOUNCEMENTS,
    val cart: List<CartEntry> = emptyList(),
    val selectedPickupSlotId: String? = "slot-2040",
    val tickets: List<TicketRecord> = MockData.INITIAL_TICKETS,
    val orders: List<OrderRecord> = MockData.INITIAL_ORDERS,
    val coupons: List<RewardCoupon> = MockData.INITIAL_COUPONS,
    val showStage: LightShowStage = LightShowStage.LOBBY,
    val assignedBlock: String = "Block B · North Bowl",
    val connectionHealth: ConnectionHealth = ConnectionHealth.HEALTHY,
    val powerMode: PowerMode = PowerMode.NORMAL,
    val isOfflineSimulated: Boolean = false,
    val showFeedback: String? = null,
    val toast: ToastMessage? = null,
    val cloudHealthStatus: String = "",
    val isCheckingCloudHealth: Boolean = false,
) {
    val activeEvent: EventSummary
        get() = MockData.EVENTS.firstOrNull { it.id == activeEventId } ?: MockData.EVENTS.first()

    val currentOverlay: OverlayRoute? get() = overlayStack.lastOrNull()

    val unreadCount: Int get() = announcements.count { !it.read }

    val cartCount: Int get() = cart.sumOf { it.quantity }

    val cartTotal: Double
        get() = cart.sumOf { entry ->
            val p = MockData.PRODUCTS.firstOrNull { it.id == entry.productId }
            val v = p?.variants?.firstOrNull { it.id == entry.variantId }
            ((p?.price ?: 0.0) + (v?.priceDelta ?: 0.0)) * entry.quantity
        }

    val shouldHideBottomNav: Boolean
        get() = (activeTab == TabId.SHOW && showStage == LightShowStage.ACTIVE) ||
            when (currentOverlay) {
                is OverlayRoute.Welcome,
                is OverlayRoute.Auth,
                is OverlayRoute.JoinEvent,
                is OverlayRoute.ConfirmEvent,
                is OverlayRoute.Booking,
                is OverlayRoute.BookingConfirm,
                is OverlayRoute.ProductDetail,
                is OverlayRoute.Cart,
                is OverlayRoute.PickupSlotPicker,
                is OverlayRoute.Checkout,
                -> true
                else -> false
            }
}

class AppViewModel : ViewModel() {
    private val _state = MutableStateFlow(AppUiState())
    val state: StateFlow<AppUiState> = _state.asStateFlow()

    private val backendAdapter = com.opticrowd.mobile.core.adapters.AwsBackendAdapter()
    private val toastIdCounter = AtomicLong(1L)

    fun checkCloudConnection() {
        if (_state.value.isCheckingCloudHealth) return
        viewModelScope.launch {
            _state.update { it.copy(isCheckingCloudHealth = true, cloudHealthStatus = "Checking...") }
            val result = backendAdapter.checkHealth()
            if (result.ok) {
                _state.update {
                    it.copy(
                        isCheckingCloudHealth = false,
                        cloudHealthStatus = "Connected · HTTP ${result.statusCode} · ${result.latencyMs}ms",
                    )
                }
            } else {
                _state.update {
                    it.copy(
                        isCheckingCloudHealth = false,
                        cloudHealthStatus = "Unreachable · ${result.error ?: "Error ${result.statusCode}"}",
                    )
                }
            }
        }
    }

    fun setThemePreference(pref: ThemePreference) {
        _state.update { it.copy(themePreference = pref) }
    }

    fun toggleDayNight() {
        _state.update {
            val next = if (it.themePreference == ThemePreference.NIGHT) ThemePreference.DAY else ThemePreference.NIGHT
            it.copy(themePreference = next)
        }
    }

    fun setActiveTab(tab: TabId) {
        _state.update { it.copy(activeTab = tab, overlayStack = emptyList()) }
    }

    fun setExploreSubTab(tab: ExploreSubTab) = _state.update { it.copy(exploreSubTab = tab) }
    fun setShopSubTab(tab: ShopSubTab) = _state.update { it.copy(shopSubTab = tab) }
    fun setWalletSubTab(tab: WalletSubTab) = _state.update { it.copy(walletSubTab = tab) }

    fun pushOverlay(route: OverlayRoute) {
        _state.update { it.copy(overlayStack = it.overlayStack + route) }
    }

    fun popOverlay() {
        _state.update {
            if (it.overlayStack.isEmpty()) it else it.copy(overlayStack = it.overlayStack.dropLast(1))
        }
    }

    fun clearOverlays() = _state.update { it.copy(overlayStack = emptyList()) }

    fun selectEvent(eventId: String) {
        _state.update { it.copy(activeEventId = eventId) }
        showToast("Switched event", "success")
    }

    fun signInAsMember(name: String, contact: String) {
        _state.update {
            it.copy(
                user = UserProfile(name = name.ifBlank { "Maya" }, contact = contact, isGuest = false),
                overlayStack = emptyList(),
            )
        }
        showToast("Signed in", "success")
    }

    fun continueAsGuest() {
        _state.update {
            it.copy(user = UserProfile(name = "Guest", contact = "", isGuest = true), overlayStack = emptyList())
        }
        showToast("Continuing as Guest", "default")
    }

    fun signOut() {
        _state.update {
            it.copy(user = UserProfile(name = "Guest", contact = "", isGuest = true))
        }
        showToast("Signed out to Guest mode", "default")
    }

    fun toggleSavedEvent(eventId: String) {
        _state.update {
            val next = if (eventId in it.savedEventIds) it.savedEventIds - eventId else it.savedEventIds + eventId
            it.copy(savedEventIds = next)
        }
    }

    fun toggleSavedSchedule(scheduleId: String) {
        _state.update {
            val adding = scheduleId !in it.savedScheduleIds
            val next = if (adding) it.savedScheduleIds + scheduleId else it.savedScheduleIds - scheduleId
            it.copy(savedScheduleIds = next)
        }
    }

    fun markAllAnnouncementsRead() {
        _state.update { s -> s.copy(announcements = s.announcements.map { it.copy(read = true) }) }
        showToast("All updates marked read", "success")
    }

    fun addToCart(productId: String, variantId: String, quantity: Int = 1) {
        _state.update { s ->
            val existing = s.cart.indexOfFirst { it.productId == productId && it.variantId == variantId }
            val nextCart = if (existing >= 0) {
                s.cart.mapIndexed { idx, e -> if (idx == existing) e.copy(quantity = e.quantity + quantity) else e }
            } else {
                s.cart + CartEntry(productId, variantId, quantity)
            }
            s.copy(cart = nextCart)
        }
        showToast("Added to cart", "success")
    }

    fun updateCartQuantity(productId: String, variantId: String, delta: Int) {
        _state.update { s ->
            val nextCart = s.cart.mapNotNull { e ->
                if (e.productId == productId && e.variantId == variantId) {
                    val q = e.quantity + delta
                    if (q <= 0) null else e.copy(quantity = q)
                } else {
                    e
                }
            }
            s.copy(cart = nextCart)
        }
    }

    fun selectPickupSlot(slotId: String) {
        _state.update { it.copy(selectedPickupSlotId = slotId) }
    }

    fun placeOrder(): String {
        val current = _state.value
        val slot = MockData.PICKUP_SLOTS.firstOrNull { it.id == current.selectedPickupSlotId }
            ?: MockData.PICKUP_SLOTS[1]
        val lineItems = current.cart.mapNotNull { entry ->
            val p = MockData.PRODUCTS.firstOrNull { it.id == entry.productId } ?: return@mapNotNull null
            val v = p.variants.firstOrNull { it.id == entry.variantId } ?: p.variants.first()
            OrderLineItem(p.name, v.label, entry.quantity, p.price + v.priceDelta)
        }
        val orderId = "ord-${UUID.randomUUID().toString().take(8)}"
        val num = 300 + abs(orderId.hashCode() % 699)
        val record = OrderRecord(
            id = orderId,
            code = "SNK-$num",
            token = "PKP-${num}X",
            stall = lineItems.firstOrNull()?.let { name ->
                MockData.PRODUCTS.firstOrNull { it.name == name.name }?.stall
            } ?: slot.stall,
            slotLabel = slot.label,
            status = OrderStage.RESERVED,
            items = lineItems,
            total = current.cartTotal,
            createdAt = "Now",
        )
        _state.update {
            it.copy(
                orders = listOf(record) + it.orders,
                cart = emptyList(),
                activeTab = TabId.WALLET,
                walletSubTab = WalletSubTab.ORDERS,
                overlayStack = listOf(OverlayRoute.PickupPass(orderId)),
            )
        }
        showToast("Order placed — pickup pass ready", "success")
        // Advance simulated timeline gently so user can see Reserved -> Preparing -> Ready
        viewModelScope.launch {
            delay(4_500)
            advanceOrderStatus(orderId, OrderStage.PREPARING)
            delay(4_500)
            advanceOrderStatus(orderId, OrderStage.READY)
        }
        return orderId
    }

    private fun advanceOrderStatus(orderId: String, next: OrderStage) {
        _state.update { s ->
            s.copy(orders = s.orders.map { if (it.id == orderId && it.status != OrderStage.COLLECTED) it.copy(status = next) else it })
        }
    }

    fun markOrderCollected(orderId: String) {
        _state.update { s ->
            s.copy(orders = s.orders.map { if (it.id == orderId) it.copy(status = OrderStage.COLLECTED) else it })
        }
        showToast("Order marked collected", "success")
    }

    fun bookTicket(eventId: String, tierId: String, quantity: Int): String {
        val event = MockData.EVENTS.first { it.id == eventId }
        val tier = event.ticketTiers.firstOrNull { it.id == tierId } ?: event.ticketTiers.first()
        val id = "tkt-${UUID.randomUUID().toString().take(8)}"
        val num = 1000 + abs(id.hashCode() % 8999)
        val ticket = TicketRecord(
            id = id,
            eventId = event.id,
            eventTitle = event.title,
            venue = event.venue,
            dateLabel = "${event.dateLabel} · ${event.startTime}",
            tierName = tier.name,
            zone = event.stage,
            quantity = quantity,
            total = tier.price * quantity,
            status = "valid",
            code = "OC-${event.code.take(3)}-$num",
        )
        _state.update {
            it.copy(
                tickets = listOf(ticket) + it.tickets,
                overlayStack = listOf(OverlayRoute.BookingConfirm(id)),
            )
        }
        showToast("Ticket added to Wallet", "success")
        return id
    }

    fun toggleCouponStatus(couponId: String, action: String) {
        _state.update { s ->
            s.copy(
                coupons = s.coupons.map { c ->
                    if (c.id == couponId) {
                        val next = when (action) {
                            "save" -> if (c.status == "saved") "available" else "saved"
                            "redeem" -> "redeemed"
                            else -> c.status
                        }
                        c.copy(status = next)
                    } else c
                }
            )
        }
        showToast(if (action == "redeem") "Coupon marked redeemed" else "Updated saved offer", "success")
    }

    fun setShowStage(stage: LightShowStage) = _state.update { it.copy(showStage = stage) }
    fun setAssignedBlock(block: String) = _state.update { it.copy(assignedBlock = block) }
    fun setConnectionHealth(health: ConnectionHealth) = _state.update { it.copy(connectionHealth = health) }
    fun setPowerMode(mode: PowerMode) = _state.update { it.copy(powerMode = mode) }
    fun setShowFeedback(feedback: String) {
        _state.update { it.copy(showFeedback = feedback) }
        showToast("Feedback recorded", "success")
    }

    fun setLocale(locale: LocaleCode) = _state.update { it.copy(settings = it.settings.copy(locale = locale)) }
    fun setTextScale(scale: TextScaleMode) = _state.update { it.copy(settings = it.settings.copy(textScale = scale)) }
    fun setReducedMotion(enabled: Boolean) = _state.update { it.copy(settings = it.settings.copy(reducedMotion = enabled)) }
    fun setLowPowerPreference(enabled: Boolean) = _state.update { it.copy(settings = it.settings.copy(lowPowerPreference = enabled)) }
    fun setNotificationsEnabled(enabled: Boolean) = _state.update { it.copy(settings = it.settings.copy(notificationsEnabled = enabled)) }
    fun setOfflineSimulated(offline: Boolean) = _state.update {
        it.copy(
            isOfflineSimulated = offline,
            connectionHealth = if (offline) ConnectionHealth.OFFLINE else ConnectionHealth.HEALTHY,
        )
    }

    fun setPermissions(camera: String, motion: String) {
        _state.update { it.copy(settings = it.settings.copy(cameraPermission = camera, motionPermission = motion)) }
    }

    fun showToast(message: String, tone: String = "default") {
        val id = toastIdCounter.getAndIncrement()
        _state.update { it.copy(toast = ToastMessage(id, message, tone)) }
        viewModelScope.launch {
            delay(2_600)
            _state.update { if (it.toast?.id == id) it.copy(toast = null) else it }
        }
    }
}
