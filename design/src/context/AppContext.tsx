import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  Announcement,
  AppSettings,
  CartEntry,
  ConnectionHealth,
  EventSummary,
  LightShowStage,
  OrderRecord,
  OverlayRoute,
  PowerMode,
  ResolvedTheme,
  RewardCoupon,
  TabId,
  ThemePreference,
  TicketRecord,
  UserProfile,
} from '../types/app';
import {
  ANNOUNCEMENTS,
  EVENTS,
  INITIAL_COUPONS,
  INITIAL_ORDERS,
  INITIAL_TICKETS,
  PICKUP_SLOTS,
  PRODUCTS,
} from '../data/mockData';
import { userCognitoAuth } from '../core/userAuth';

interface SnackbarMessage {
  id: number;
  message: string;
  tone?: 'default' | 'success' | 'caution' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

interface AppContextValue {
  // Theme & viewport
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setThemePreference: (pref: ThemePreference) => void;
  cycleTheme: () => void;

  // Navigation
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
  overlayStack: OverlayRoute[];
  currentOverlay: OverlayRoute | null;
  pushOverlay: (route: OverlayRoute) => void;
  popOverlay: () => void;
  replaceOverlay: (route: OverlayRoute) => void;
  clearOverlays: () => void;
  exploreSubTab: 'events' | 'schedule' | 'map';
  setExploreSubTab: (t: 'events' | 'schedule' | 'map') => void;
  walletSubTab: 'tickets' | 'orders' | 'rewards';
  setWalletSubTab: (t: 'tickets' | 'orders' | 'rewards') => void;

  // Auth & Events
  user: UserProfile;
  loginAsMember: (name: string, contact: string) => void;
  continueAsGuest: () => void;
  signOut: () => void;
  joinedEventIds: string[];
  activeEventId: string;
  activeEvent: EventSummary;
  setActiveEventId: (id: string) => void;
  joinEvent: (eventId: string) => void;

  // Schedule & Announcements
  savedScheduleIds: string[];
  toggleSavedSchedule: (id: string) => void;
  announcements: Announcement[];
  unreadCount: number;
  markAllAnnouncementsRead: () => void;

  // Saved events (Explore filter)
  savedEventIds: string[];
  toggleSavedEvent: (id: string) => void;

  // Shop / Cart
  cart: CartEntry[];
  cartCount: number;
  cartSubtotal: number;
  selectedSlotId: string;
  setSelectedSlotId: (id: string) => void;
  addToCart: (productId: string, variantId: string, qty?: number) => void;
  updateCartQty: (productId: string, variantId: string, delta: number) => void;
  removeFromCart: (productId: string, variantId: string) => void;
  clearCart: () => void;

  // Wallet
  tickets: TicketRecord[];
  orders: OrderRecord[];
  coupons: RewardCoupon[];
  createTicketOrder: (
    eventId: string,
    tierId: string,
    quantity: number
  ) => TicketRecord;
  placeShopOrder: () => OrderRecord | null;
  advanceOrderStatus: (orderId: string) => void;
  cancelOrder: (orderId: string) => void;
  saveCoupon: (id: string) => void;
  redeemCoupon: (id: string) => void;

  // Light show state
  showStage: LightShowStage;
  setShowStage: (s: LightShowStage) => void;
  arucoCode: string;
  assignedBlock: string;
  setAssignedBlock: (value: string) => void;
  connectionHealth: ConnectionHealth;
  setConnectionHealth: (h: ConnectionHealth) => void;
  powerMode: PowerMode;
  setPowerMode: (m: PowerMode) => void;
  isOfflineSimulated: boolean;
  setIsOfflineSimulated: (v: boolean) => void;
  showFeedback: string | null;
  setShowFeedback: (v: string | null) => void;

  // Settings & Toast
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  snackbar: SnackbarMessage | null;
  toast: (
    message: string,
    tone?: SnackbarMessage['tone'],
    actionLabel?: string,
    onAction?: () => void
  ) => void;
  dismissToast: () => void;
  resetDemo: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const STORAGE_KEY = 'opticcrowd_prototype_v1';

interface PersistedState {
  themePreference?: ThemePreference;
  user?: UserProfile;
  joinedEventIds?: string[];
  activeEventId?: string;
  savedScheduleIds?: string[];
  savedEventIds?: string[];
  settings?: AppSettings;
}

function loadPersisted(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as PersistedState;
  } catch {
    return {};
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(() => loadPersisted(), []);

  const [themePreference, setThemePreference] = useState<ThemePreference>(
    initial.themePreference ?? 'night'
  );
  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [overlayStack, setOverlayStack] = useState<OverlayRoute[]>([
    // Land directly on Home hub so reviewers see priority flows right away;
    // Welcome/Sign-in is 1 tap from Profile or Join Event.
  ]);
  const [exploreSubTab, setExploreSubTab] = useState<'events' | 'schedule' | 'map'>('events');
  const [walletSubTab, setWalletSubTab] = useState<'tickets' | 'orders' | 'rewards'>('tickets');

  const [user, setUser] = useState<UserProfile>(() => {
    const stored = userCognitoAuth.loadSession();
    if (stored) {
      return {
        name: stored.displayName,
        contact: stored.email,
        isGuest: false,
      };
    }
    return initial.user ?? {
      name: 'Guest Attendee',
      contact: 'No account linked',
      isGuest: true,
    };
  });
  const [joinedEventIds, setJoinedEventIds] = useState<string[]>(
    initial.joinedEventIds ?? ['evt-solstice']
  );
  const [activeEventId, setActiveEventId] = useState<string>(
    initial.activeEventId ?? 'evt-solstice'
  );
  const [savedScheduleIds, setSavedScheduleIds] = useState<string[]>(
    initial.savedScheduleIds ?? ['sch-2']
  );
  const [savedEventIds, setSavedEventIds] = useState<string[]>(
    initial.savedEventIds ?? ['evt-solstice']
  );
  const [announcements, setAnnouncements] = useState<Announcement[]>(ANNOUNCEMENTS);

  const [cart, setCart] = useState<CartEntry[]>([]);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('slot-2040');

  const [tickets, setTickets] = useState<TicketRecord[]>(INITIAL_TICKETS);
  const [orders, setOrders] = useState<OrderRecord[]>(INITIAL_ORDERS);
  const [coupons, setCoupons] = useState<RewardCoupon[]>(INITIAL_COUPONS);

  const [showStage, setShowStage] = useState<LightShowStage>('lobby');
  const [arucoCode] = useState<string>('ARU-4B-729');
  const [assignedBlock, setAssignedBlock] = useState('Block B · North Bowl');
  const [connectionHealth, setConnectionHealth] = useState<ConnectionHealth>('healthy');
  const [powerMode, setPowerMode] = useState<PowerMode>('normal');
  const [isOfflineSimulated, setIsOfflineSimulated] = useState<boolean>(false);
  const [showFeedback, setShowFeedback] = useState<string | null>(null);

  const [settings, setSettings] = useState<AppSettings>(
    initial.settings ?? {
      locale: 'en',
      textScale: 'default',
      reducedMotion: false,
      notificationsEnabled: true,
      lowPowerPreference: false,
      cameraPermission: 'prompt',
      motionPermission: 'prompt',
    }
  );

  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: ResolvedTheme =
    themePreference === 'auto' ? (systemDark ? 'night' : 'day') : themePreference;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    document.documentElement.setAttribute(
      'data-reduced-motion',
      settings.reducedMotion ? 'true' : 'false'
    );
    document.documentElement.setAttribute(
      'data-low-power',
      settings.lowPowerPreference ? 'true' : 'false'
    );
    document.documentElement.setAttribute('data-text-scale', settings.textScale);
    document.documentElement.setAttribute('dir', settings.locale === 'ar' ? 'rtl' : 'ltr');
    document.documentElement.setAttribute('lang', settings.locale);
    const metaTheme = document.getElementById('meta-theme-color');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolvedTheme === 'night' ? '#100B11' : '#FAF6F2');
    }
  }, [resolvedTheme, settings]);

  useEffect(() => {
    try {
      const payload: PersistedState = {
        themePreference,
        user,
        joinedEventIds,
        activeEventId,
        savedScheduleIds,
        savedEventIds,
        settings,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors in restricted browsers
    }
  }, [
    themePreference,
    user,
    joinedEventIds,
    activeEventId,
    savedScheduleIds,
    savedEventIds,
    settings,
  ]);

  const toast = (
    message: string,
    tone: SnackbarMessage['tone'] = 'default',
    actionLabel?: string,
    onAction?: () => void
  ) => {
    const id = Date.now();
    setSnackbar({ id, message, tone, actionLabel, onAction });
    window.setTimeout(() => {
      setSnackbar((curr) => (curr && curr.id === id ? null : curr));
    }, 3600);
  };

  const dismissToast = () => setSnackbar(null);

  const cycleTheme = () => {
    const next: ThemePreference = resolvedTheme === 'day' ? 'night' : 'day';
    setThemePreference(next);
    toast(
      next === 'night'
        ? 'Night mode enabled — low-glare dark surfaces'
        : 'Daylight mode enabled — high-contrast outdoor theme',
      'default'
    );
  };

  const pushOverlay = (route: OverlayRoute) => {
    setOverlayStack((prev) => [...prev, route]);
  };
  const popOverlay = () => {
    setOverlayStack((prev) => prev.slice(0, -1));
  };
  const replaceOverlay = (route: OverlayRoute) => {
    setOverlayStack((prev) => [...prev.slice(0, -1), route]);
  };
  const clearOverlays = () => setOverlayStack([]);
  const currentOverlay = overlayStack.length > 0 ? overlayStack[overlayStack.length - 1] : null;

  const activeEvent = EVENTS.find((e) => e.id === activeEventId) ?? EVENTS[0];

  const loginAsMember = (name: string, contact: string) => {
    setUser({ name: name.trim() || 'OptiCrowd Member', contact: contact.trim(), isGuest: false });
    toast('Signed in to your OptiCrowd account', 'success');
  };

  const continueAsGuest = () => {
    userCognitoAuth.clearSession();
    setUser({
      name: 'Guest Attendee',
      contact: 'No account linked',
      isGuest: true,
    });
    toast('Continuing as Guest — no account needed for the light show', 'default');
  };

  const signOut = () => {
    userCognitoAuth.clearSession();
    setUser({
      name: 'Guest Attendee',
      contact: 'No account linked',
      isGuest: true,
    });
    toast('Signed out cleanly', 'default');
  };

  const joinEvent = (eventId: string) => {
    setJoinedEventIds((prev) => (prev.includes(eventId) ? prev : [...prev, eventId]));
    setActiveEventId(eventId);
    const ev = EVENTS.find((e) => e.id === eventId);
    toast(`Joined ${ev?.title ?? 'event'}`, 'success');
  };

  const toggleSavedSchedule = (id: string) => {
    setSavedScheduleIds((prev) => {
      const exists = prev.includes(id);
      toast(
        exists ? 'Reminder removed' : 'Performance saved with opt-in reminder',
        exists ? 'default' : 'success'
      );
      return exists ? prev.filter((x) => x !== id) : [...prev, id];
    });
  };

  const toggleSavedEvent = (id: string) => {
    setSavedEventIds((prev) => {
      const exists = prev.includes(id);
      toast(exists ? 'Removed from saved events' : 'Saved event', 'default');
      return exists ? prev.filter((x) => x !== id) : [...prev, id];
    });
  };

  const unreadCount = announcements.filter((a) => !a.read).length;
  const markAllAnnouncementsRead = () => {
    setAnnouncements((prev) => prev.map((a) => ({ ...a, read: true })));
  };

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartSubtotal = cart.reduce((sum, entry) => {
    const prod = PRODUCTS.find((p) => p.id === entry.productId);
    const variant = prod?.variants.find((v) => v.id === entry.variantId);
    if (!prod || !variant) return sum;
    return sum + (prod.price + variant.priceDelta) * entry.quantity;
  }, 0);

  const addToCart = (productId: string, variantId: string, qty = 1) => {
    const prod = PRODUCTS.find((p) => p.id === productId);
    const variant = prod?.variants.find((v) => v.id === variantId);
    if (!prod || !variant || !variant.inStock || prod.stock === 'sold-out') {
      toast('Selected item or variant is out of stock', 'error');
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === productId && i.variantId === variantId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: Math.min(10, next[idx].quantity + qty) };
        return next;
      }
      return [...prev, { productId, variantId, quantity: qty }];
    });
    toast(`Added ${prod.name} to basket`, 'success', 'View Cart', () => {
      setActiveTab('shop');
      pushOverlay({ type: 'cart' });
    });
  };

  const updateCartQty = (productId: string, variantId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) =>
          i.productId === productId && i.variantId === variantId
            ? { ...i, quantity: Math.max(0, Math.min(10, i.quantity + delta)) }
            : i
        )
        .filter((i) => i.quantity > 0)
    );
  };

  const removeFromCart = (productId: string, variantId: string) => {
    setCart((prev) =>
      prev.filter((i) => !(i.productId === productId && i.variantId === variantId))
    );
    toast('Item removed from basket', 'default');
  };

  const clearCart = () => setCart([]);

  const createTicketOrder = (
    eventId: string,
    tierId: string,
    quantity: number
  ): TicketRecord => {
    const ev = EVENTS.find((e) => e.id === eventId) ?? EVENTS[0];
    const tier = ev.ticketTiers.find((t) => t.id === tierId) ?? ev.ticketTiers[0];
    const suffix = Math.floor(1000 + Math.random() * 8999);
    const ticket: TicketRecord = {
      id: `tkt-${Date.now()}`,
      eventId: ev.id,
      eventTitle: ev.title,
      venue: ev.venue,
      dateLabel: `${ev.dateLabel} · ${ev.startTime}`,
      tierName: tier.name,
      zone: ev.stage,
      quantity,
      total: tier.price * quantity,
      status: 'valid',
      code: `OC-${ev.code.slice(0, 3)}-${suffix}`,
      isDemo: true,
    };
    setTickets((prev) => [ticket, ...prev]);
    return ticket;
  };

  const placeShopOrder = (): OrderRecord | null => {
    if (isOfflineSimulated || connectionHealth === 'offline') {
      toast('Cannot confirm orders while offline. Reconnect to submit.', 'error');
      return null;
    }
    if (cart.length === 0) return null;
    const slot = PICKUP_SLOTS.find((s) => s.id === selectedSlotId) ?? PICKUP_SLOTS[1];
    const items = cart
      .map((entry) => {
        const prod = PRODUCTS.find((p) => p.id === entry.productId);
        const variant = prod?.variants.find((v) => v.id === entry.variantId);
        if (!prod || !variant) return null;
        return {
          name: prod.name,
          variant: variant.label,
          quantity: entry.quantity,
          unitPrice: prod.price + variant.priceDelta,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    const num = Math.floor(210 + Math.random() * 780);
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const order: OrderRecord = {
      id: `ord-${Date.now()}`,
      code: `SNK-${num}`,
      token: `DEMO-PKP-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${num}`,
      stall: slot.stall,
      slotLabel: slot.label,
      status: 'reserved',
      items,
      total: cartSubtotal,
      createdAt: `${hh}:${mm}`,
      isDemo: true,
    };
    setOrders((prev) => [order, ...prev]);
    setCart([]);
    return order;
  };

  const advanceOrderStatus = (orderId: string) => {
    const flow: OrderRecord['status'][] = ['reserved', 'preparing', 'ready', 'collected'];
    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        const idx = flow.indexOf(o.status);
        if (idx === -1 || idx === flow.length - 1) return o;
        return { ...o, status: flow[idx + 1] };
      })
    );
  };

  const cancelOrder = (orderId: string) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: 'cancelled' } : o))
    );
    toast('Demo reservation cancelled', 'caution');
  };

  const saveCoupon = (id: string) => {
    setCoupons((prev) =>
      prev.map((c) => (c.id === id && c.status === 'available' ? { ...c, status: 'saved' } : c))
    );
    toast('Offer saved to Wallet', 'success');
  };

  const redeemCoupon = (id: string) => {
    setCoupons((prev) =>
      prev.map((c) => (c.id === id && c.status !== 'redeemed' ? { ...c, status: 'redeemed' } : c))
    );
    toast('Marked as redeemed (demo coupon)', 'success');
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const resetDemo = () => {
    localStorage.removeItem(STORAGE_KEY);
    setThemePreference('night');
    setUser({ name: 'Guest Attendee', contact: 'No account linked', isGuest: true });
    setJoinedEventIds(['evt-solstice']);
    setActiveEventId('evt-solstice');
    setSavedScheduleIds(['sch-2']);
    setSavedEventIds(['evt-solstice']);
    setCart([]);
    setTickets(INITIAL_TICKETS);
    setOrders(INITIAL_ORDERS);
    setCoupons(INITIAL_COUPONS);
    setAnnouncements(ANNOUNCEMENTS);
    setShowStage('lobby');
    setConnectionHealth('healthy');
    setPowerMode('normal');
    setIsOfflineSimulated(false);
    setSettings({
      locale: 'en',
      textScale: 'default',
      reducedMotion: false,
      notificationsEnabled: true,
      lowPowerPreference: false,
      cameraPermission: 'prompt',
      motionPermission: 'prompt',
    });
    setOverlayStack([]);
    setActiveTab('home');
    toast('Prototype state reset to defaults', 'default');
  };

  return (
    <AppContext.Provider
      value={{
        themePreference,
        resolvedTheme,
        setThemePreference,
        cycleTheme,
        activeTab,
        setActiveTab,
        overlayStack,
        currentOverlay,
        pushOverlay,
        popOverlay,
        replaceOverlay,
        clearOverlays,
        exploreSubTab,
        setExploreSubTab,
        walletSubTab,
        setWalletSubTab,
        user,
        loginAsMember,
        continueAsGuest,
        signOut,
        joinedEventIds,
        activeEventId,
        activeEvent,
        setActiveEventId,
        joinEvent,
        savedScheduleIds,
        toggleSavedSchedule,
        announcements,
        unreadCount,
        markAllAnnouncementsRead,
        savedEventIds,
        toggleSavedEvent,
        cart,
        cartCount,
        cartSubtotal,
        selectedSlotId,
        setSelectedSlotId,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        tickets,
        orders,
        coupons,
        createTicketOrder,
        placeShopOrder,
        advanceOrderStatus,
        cancelOrder,
        saveCoupon,
        redeemCoupon,
        showStage,
        setShowStage,
        arucoCode,
        assignedBlock,
        setAssignedBlock,
        connectionHealth,
        setConnectionHealth,
        powerMode,
        setPowerMode,
        isOfflineSimulated,
        setIsOfflineSimulated,
        showFeedback,
        setShowFeedback,
        settings,
        updateSettings,
        snackbar,
        toast,
        dismissToast,
        resetDemo,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
