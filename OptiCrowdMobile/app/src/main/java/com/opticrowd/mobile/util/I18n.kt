package com.opticrowd.mobile.util

import com.opticrowd.mobile.data.LocaleCode
import java.text.NumberFormat
import java.util.Locale

object I18n {
    private val en = mapOf(
        "home" to "Home",
        "explore" to "Explore",
        "lightShow" to "Light Show",
        "shop" to "Shop",
        "wallet" to "Wallet",
        "dayMode" to "Daylight",
        "nightMode" to "Night",
        "autoMode" to "Auto",
        "joinLightShow" to "Join Light Show",
        "lineup" to "Lineup",
        "shopSnacks" to "Shop Snacks",
        "bookTickets" to "Book Tickets",
        "venueMap" to "Venue Map",
        "nextUp" to "Next up",
        "announcements" to "Operational updates",
        "sponsored" to "Sponsored",
        "viewOffer" to "View Offer",
        "viewCart" to "View Cart",
        "addToCart" to "Add to Cart",
        "checkout" to "Checkout",
        "back" to "Back",
        "cancel" to "Cancel",
        "confirm" to "Confirm",
        "retry" to "Retry",
        "offlineBanner" to "You are offline. Cached show guidance and tickets remain available.",
        "demoLabel" to "Demo · Simulated flow",
        "save" to "Save",
        "saved" to "Saved",
        "tickets" to "Tickets",
        "orders" to "Orders",
        "rewards" to "Rewards",
        "snacksDrinks" to "Snacks & Drinks",
        "merchandise" to "Merchandise",
        "leaveShow" to "Leave Show",
        "exitShow" to "Exit Show",
        "helpDesk" to "Help Desk",
        "settings" to "Settings",
    )

    private val ar = mapOf(
        "home" to "الرئيسية",
        "explore" to "استكشاف",
        "lightShow" to "عرض الضوء",
        "shop" to "المتجر",
        "wallet" to "المحفظة",
        "dayMode" to "نهاري",
        "nightMode" to "ليلي",
        "autoMode" to "تلقائي",
        "joinLightShow" to "انضم لعرض الضوء",
        "lineup" to "البرنامج",
        "shopSnacks" to "وجبات خفيفة",
        "bookTickets" to "احجز تذاكر",
        "venueMap" to "خريطة الموقع",
        "nextUp" to "التالي",
        "announcements" to "تحديثات التشغيل",
        "sponsored" to "إعلان مدعوم",
        "viewOffer" to "عرض العرض",
        "viewCart" to "عرض السلة",
        "addToCart" to "أضف إلى السلة",
        "checkout" to "إتمام الطلب",
        "back" to "رجوع",
        "cancel" to "إلغاء",
        "confirm" to "تأكيد",
        "retry" to "إعادة المحاولة",
        "offlineBanner" to "أنت غير متصل. تبقى التذاكر وإرشادات العرض المحفوظة متاحة.",
        "demoLabel" to "نموذج أولي · تدفق محاكى",
        "save" to "حفظ",
        "saved" to "محفوظ",
        "tickets" to "التذاكر",
        "orders" to "الطلبات",
        "rewards" to "المكافآت",
        "snacksDrinks" to "مأكولات ومشروبات",
        "merchandise" to "منتجات",
        "leaveShow" to "مغادرة العرض",
        "exitShow" to "خروج",
        "helpDesk" to "مركز المساعدة",
        "settings" to "الإعدادات",
    )

    fun tr(locale: LocaleCode, key: String): String =
        (if (locale == LocaleCode.AR) ar[key] else en[key]) ?: en[key] ?: key

    fun formatCurrency(amount: Double, locale: LocaleCode): String = try {
        val nf = NumberFormat.getCurrencyInstance(
            if (locale == LocaleCode.AR) Locale("ar", "EG") else Locale.US
        )
        nf.minimumFractionDigits = if (amount % 1.0 == 0.0) 0 else 2
        nf.maximumFractionDigits = 2
        nf.format(amount)
    } catch (_: Exception) {
        "$%.2f".format(amount)
    }
}
