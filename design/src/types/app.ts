export type ThemePreference = 'auto' | 'day' | 'night';
export type ResolvedTheme = 'day' | 'night';
export type TabId = 'home' | 'explore' | 'show' | 'shop' | 'wallet';
export type Locale = 'en' | 'ar';
export type TextScale = 'default' | 'large' | 'xl';

export type OverlayRoute =
  | { type: 'welcome' }
  | { type: 'auth'; mode: 'login' | 'signup'; returnTo?: OverlayRoute }
  | { type: 'join' }
  | { type: 'confirm-event'; eventId: string }
  | { type: 'event-detail'; eventId: string }
  | { type: 'booking'; eventId: string }
  | { type: 'booking-confirm'; ticketId: string }
  | { type: 'product-detail'; productId: string }
  | { type: 'cart' }
  | { type: 'pickup-slot' }
  | { type: 'checkout' }
  | { type: 'ticket-detail'; ticketId: string }
  | { type: 'pickup-pass'; orderId: string }
  | { type: 'notifications' }
  | { type: 'profile' }
  | { type: 'help' };

export type ConnectionHealth =
  | 'healthy'
  | 'weak'
  | 'reconnecting'
  | 'resync'
  | 'offline';

export type PowerMode = 'normal' | 'low-power' | 'positioning-unavailable';

export type LightShowStage =
  | 'lobby'
  | 'register'
  | 'calibrate'
  | 'ready'
  | 'active'
  | 'complete';

export type OrderStatus =
  | 'reserved'
  | 'preparing'
  | 'ready'
  | 'collected'
  | 'cancelled'
  | 'expired';

export interface EventSummary {
  id: string;
  code: string;
  title: string;
  venue: string;
  city: string;
  dateLabel: string;
  startTime: string;
  nextShowTime: string;
  nextShowTitle: string;
  stage: string;
  priceFrom: number;
  status: 'available' | 'low' | 'sold-out';
  category: 'Music' | 'Light Show' | 'Art Walk' | 'Family';
  image: string;
  description: string;
  accessibility: string[];
  programme: { time: string; title: string; stage: string }[];
  ticketTiers: {
    id: string;
    name: string;
    price: number;
    perks: string;
    remaining: number;
  }[];
  joined?: boolean;
}

export interface ScheduleItem {
  id: string;
  eventId: string;
  time: string;
  endTime: string;
  title: string;
  artist: string;
  stage: string;
  category: 'Light Show' | 'Live Set' | 'Talk' | 'Finale';
  status: 'on-time' | 'delayed' | 'cancelled' | 'live';
  delayNote?: string;
}

export interface Announcement {
  id: string;
  timestamp: string;
  title: string;
  body: string;
  severity: 'info' | 'caution' | 'success';
  read: boolean;
}

export interface VenuePOI {
  id: string;
  name: string;
  kind: 'stage' | 'snacks' | 'merch' | 'help' | 'washroom' | 'exit';
  zone: string;
  walkMinutes: number;
  x: number; // 0-100 SVG coord
  y: number; // 0-100 SVG coord
  accessible: boolean;
  directions: string;
}

export interface ProductItem {
  id: string;
  name: string;
  kind: 'snacks' | 'merch';
  category: string;
  price: number;
  image: string;
  stall: string;
  description: string;
  stock: 'in-stock' | 'low-stock' | 'sold-out';
  variants: { id: string; label: string; priceDelta: number; inStock: boolean }[];
  ingredients?: string;
  allergens?: string[];
  prepTime?: string;
}

export interface CartEntry {
  productId: string;
  variantId: string;
  quantity: number;
}

export interface PickupSlot {
  id: string;
  label: string;
  startHour: string;
  endHour: string;
  status: 'available' | 'filling' | 'sold-out';
  stall: string;
  conflictsWithScheduleId?: string;
}

export interface OrderRecord {
  id: string;
  code: string;
  token: string;
  stall: string;
  slotLabel: string;
  status: OrderStatus;
  items: { name: string; variant: string; quantity: number; unitPrice: number }[];
  total: number;
  createdAt: string;
  isDemo: true;
}

export interface TicketRecord {
  id: string;
  eventId: string;
  eventTitle: string;
  venue: string;
  dateLabel: string;
  tierName: string;
  zone: string;
  quantity: number;
  total: number;
  status: 'valid' | 'used' | 'expired';
  code: string;
  isDemo: true;
}

export interface RewardCoupon {
  id: string;
  sponsor: string;
  title: string;
  offer: string;
  expires: string;
  terms: string;
  status: 'available' | 'saved' | 'redeemed';
  kind: 'benefit' | 'sponsor';
  code: string;
}

export interface UserProfile {
  name: string;
  contact: string;
  isGuest: boolean;
}

export interface AppSettings {
  locale: Locale;
  textScale: TextScale;
  reducedMotion: boolean;
  notificationsEnabled: boolean;
  lowPowerPreference: boolean;
  cameraPermission: 'prompt' | 'granted' | 'denied';
  motionPermission: 'prompt' | 'granted' | 'denied';
}
