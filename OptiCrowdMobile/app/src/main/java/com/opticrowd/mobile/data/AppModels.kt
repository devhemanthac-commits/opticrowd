package com.opticrowd.mobile.data

import androidx.annotation.DrawableRes

enum class ThemePreference { AUTO, DAY, NIGHT }
enum class TabId { HOME, EXPLORE, SHOW, SHOP, WALLET }
enum class ExploreSubTab { EVENTS, SCHEDULE, MAP }
enum class ShopSubTab { SNACKS, MERCH }
enum class WalletSubTab { TICKETS, ORDERS, REWARDS }
enum class LocaleCode(val code: String) { EN("en"), AR("ar") }
enum class TextScaleMode(val label: String, val multiplier: Float) {
    DEFAULT("Default", 1.0f),
    LARGE("Large", 1.12f),
    XL("XL", 1.22f),
}

enum class ConnectionHealth(val label: String) {
    HEALTHY("Healthy"),
    WEAK("Weak"),
    RECONNECTING("Reconnecting"),
    RESYNC("Resync Required"),
    OFFLINE("Offline"),
}

enum class PowerMode { NORMAL, LOW_POWER, POSITIONING_UNAVAILABLE }

enum class LightShowStage { LOBBY, REGISTER, CALIBRATE, READY, ACTIVE, COMPLETE }

enum class OrderStage { RESERVED, PREPARING, READY, COLLECTED, CANCELLED, EXPIRED }

sealed interface OverlayRoute {
    data object Welcome : OverlayRoute
    data class Auth(val signup: Boolean = false) : OverlayRoute
    data object JoinEvent : OverlayRoute
    data class ConfirmEvent(val eventId: String) : OverlayRoute
    data class EventDetail(val eventId: String) : OverlayRoute
    data class Booking(val eventId: String) : OverlayRoute
    data class BookingConfirm(val ticketId: String) : OverlayRoute
    data class ProductDetail(val productId: String) : OverlayRoute
    data object Cart : OverlayRoute
    data object PickupSlotPicker : OverlayRoute
    data object Checkout : OverlayRoute
    data class TicketDetail(val ticketId: String) : OverlayRoute
    data class PickupPass(val orderId: String) : OverlayRoute
    data object Notifications : OverlayRoute
    data object Profile : OverlayRoute
    data object Help : OverlayRoute
}

data class ProgrammeItem(val time: String, val title: String, val stage: String)

data class TicketTier(
    val id: String,
    val name: String,
    val price: Double,
    val perks: String,
    val remaining: Int,
)

data class EventSummary(
    val id: String,
    val code: String,
    val title: String,
    val venue: String,
    val city: String,
    val dateLabel: String,
    val startTime: String,
    val nextShowTime: String,
    val nextShowTitle: String,
    val stage: String,
    val priceFrom: Double,
    val status: String, // available | low | sold-out
    val category: String,
    @DrawableRes val imageRes: Int,
    val description: String,
    val accessibility: List<String>,
    val programme: List<ProgrammeItem>,
    val ticketTiers: List<TicketTier>,
    val joined: Boolean = false,
)

data class ScheduleItem(
    val id: String,
    val eventId: String,
    val time: String,
    val endTime: String,
    val title: String,
    val artist: String,
    val stage: String,
    val category: String,
    val status: String, // on-time | delayed | cancelled | live
    val delayNote: String? = null,
)

data class Announcement(
    val id: String,
    val timestamp: String,
    val title: String,
    val body: String,
    val severity: String, // info | caution | success
    val read: Boolean,
)

data class VenuePOI(
    val id: String,
    val name: String,
    val kind: String, // stage | snacks | merch | help | washroom | exit
    val zone: String,
    val walkMinutes: Int,
    val x: Float, // 0..100
    val y: Float, // 0..100
    val accessible: Boolean,
    val directions: String,
)

data class ProductVariant(
    val id: String,
    val label: String,
    val priceDelta: Double,
    val inStock: Boolean,
)

data class ProductItem(
    val id: String,
    val name: String,
    val kind: String, // snacks | merch
    val category: String,
    val price: Double,
    @DrawableRes val imageRes: Int,
    val stall: String,
    val description: String,
    val stock: String, // in-stock | low-stock | sold-out
    val variants: List<ProductVariant>,
    val ingredients: String? = null,
    val allergens: List<String> = emptyList(),
    val prepTime: String? = null,
)

data class CartEntry(
    val productId: String,
    val variantId: String,
    val quantity: Int,
)

data class PickupSlot(
    val id: String,
    val label: String,
    val startHour: String,
    val endHour: String,
    val status: String, // available | filling | sold-out
    val stall: String,
    val conflictsWithScheduleId: String? = null,
)

data class OrderLineItem(
    val name: String,
    val variant: String,
    val quantity: Int,
    val unitPrice: Double,
)

data class OrderRecord(
    val id: String,
    val code: String,
    val token: String,
    val stall: String,
    val slotLabel: String,
    val status: OrderStage,
    val items: List<OrderLineItem>,
    val total: Double,
    val createdAt: String,
    val isDemo: Boolean = true,
)

data class TicketRecord(
    val id: String,
    val eventId: String,
    val eventTitle: String,
    val venue: String,
    val dateLabel: String,
    val tierName: String,
    val zone: String,
    val quantity: Int,
    val total: Double,
    val status: String, // valid | used | expired
    val code: String,
    val isDemo: Boolean = true,
)

data class RewardCoupon(
    val id: String,
    val sponsor: String,
    val title: String,
    val offer: String,
    val expires: String,
    val terms: String,
    val status: String, // available | saved | redeemed
    val kind: String, // benefit | sponsor
    val code: String,
)

data class UserProfile(
    val name: String = "Guest",
    val contact: String = "",
    val isGuest: Boolean = true,
)

data class AppSettings(
    val locale: LocaleCode = LocaleCode.EN,
    val textScale: TextScaleMode = TextScaleMode.DEFAULT,
    val reducedMotion: Boolean = false,
    val notificationsEnabled: Boolean = true,
    val lowPowerPreference: Boolean = false,
    val cameraPermission: String = "prompt", // prompt | granted | denied
    val motionPermission: String = "prompt",
)

data class ToastMessage(
    val id: Long,
    val message: String,
    val tone: String = "default", // default | success | caution | error
)
