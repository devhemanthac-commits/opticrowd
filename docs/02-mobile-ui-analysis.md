# OptiCrowd — Mobile UI Requirements Analysis

**Source:** [OptiCrowd_Mobile_UI_Requirements.txt](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/OptiCrowd_Mobile_UI_Requirements.txt)  
**Target Platform:** Attendee mobile app (Android + iPhone, with browser guest fallback)  
**Scope:** Functional prototype (Organiser controls & vendor fulfillment live on separate web/portal interfaces)

---

## 1. Information Architecture & Navigation
- **5 Fixed Bottom Tabs:** `Home` | `Explore` | `Light Show` *(prominent center action)* | `Shop` | `Wallet`
- **Top Bar:** Event selector, Profile/Settings (top-right avatar), Notifications (bell)
- **Navigation Rules:**
  - Bottom navigation hides during **active light shows** and **checkout**.
  - Safe areas, scrollable content, and persistent top-left back navigation.

---

## 2. Core User Flows & Priorities

### Priority 1 (Must-Have Core Flows)
1. **Auth / Event Join:** `Welcome` → `Join Event` (QR scan with camera-on-demand + manual code fallback) → `Home`
   - Guest access allowed for light shows; account required only for transactions.
2. **Home Tab (Event Hub):** Hero card (`Join Light Show` CTA) → `Light Show`; Quick Actions (`Lineup`, `Shop Snacks`, `Book Tickets`, `Venue Map`); Next-up schedule cards; time-stamped announcements; non-intrusive Sponsored card below core tasks.
3. **Light Show Tab (Core Experience):**
   - Flow: `Join` → `Register` (ArUco/visual identifier + manual fallback) → `Calibrate` (status only, no raw GPS/XYZ) → `Ready` → `Display` (fullscreen color rendering, no ads/tabs/per-frame streaming, accessible exit) → `Complete`.
   - Resilience: Connection states (`Healthy`, `Weak`, `Reconnecting`, `Resync Required`), cached playback during brief outages, neutral/black fallback on sync/lease loss, battery/thermal modes.
   - Native ARCore/ARKit optional; browser/unsupported devices fall back to static or organizer-assisted mapping.
4. **Shop → Pickup Pass:**
   - Flow: `Shop` (`Snacks & Drinks` | `Merchandise`) → `Product` → `Cart` → `Pickup Slot` (with saved-show conflict warnings) → `Confirm` (demo payment) → `Wallet / Pickup Pass` (one-time QR/token, status timeline: `Reserved` → `Preparing` → `Ready` → `Collected`).

### Priority 2 (Clearly Labelled Prototype Flows)
5. **Explore Tab:** Search/filter events, event details, visibly simulated ticket booking, schedule timeline with opt-in reminders, venue map with readable list/directions fallback.
6. **Wallet Tab:** `Tickets` | `Orders` | `Rewards` (sponsor coupons, no auto-redemption, empty-state CTAs).
7. **Profile / Support:** Account controls, accessibility/i18n settings (Unicode, RTL, reduced motion, low-power mode), help desk (explicitly directs emergencies to staff/local services, not a certified safety system).

---

## 3. Design System & Component Inventory
- **Palette (Arctic Winter):**
  - Background `#F4F6FB` | Surface `#FFFFFF` | Primary `#4540C7`
  - Text `#121C32` | Secondary `#536176`
  - Success `#16775D` | Caution `#A56003` | Error `#BD343F`
  - Active Show Mode: `#09132B` + display colors
- **Typography & Layout:** Inter / system sans (`28px` title, `19px` section, `16px` body, `13-14px` secondary); `18px` gutters; `8/12/16/24px` spacing; `16-20px` card radius; `44x44dp` min hit targets (`48dp` preferred), `52dp` main CTA height; `160-220ms` subtle motion.
- **Key Reusable Components (28):** `AppBar`, `BottomNav`, `EventHero`, `EventCard`, `ScheduleRow`, `SearchBar`, `FilterChips`, `StatusBadge`, `Banner`, `PermissionSheet`, `LoadingSkeleton`, `EmptyState`, `ErrorState`, `ProductCard`, `QuantityStepper`, `CartBar`, `PickupSlotCard`, `TicketCard`, `QRPass`, `OrderTimeline`, `SponsorCard`, `CouponCard`, `SettingsToggle`, `ConnectionStatus`, `SpatialRegistrationCard`, `SyncIndicator`, `ShowCountdown`, `FullscreenDisplay`, `ConfirmationSheet`, `AccessibleExitButton`, `Snackbar`.
- **Quality & State Coverage:** Every actionable screen must handle loading, empty, success, error, disabled, permission-denied, and offline states, with duplicate-submission prevention and screen-reader/keyboard/landscape support.
