import { Locale } from '../types/app';

export const TRANSLATIONS: Record<Locale, Record<string, string>> = {
  en: {
    home: 'Home',
    explore: 'Explore',
    lightShow: 'Light Show',
    shop: 'Shop',
    wallet: 'Wallet',
    dayMode: 'Daylight',
    nightMode: 'Night',
    autoMode: 'Auto',
    joinLightShow: 'Join Light Show',
    lineup: 'Lineup',
    shopSnacks: 'Shop Snacks',
    bookTickets: 'Book Tickets',
    venueMap: 'Venue Map',
    nextUp: 'Next up',
    announcements: 'Operational updates',
    sponsored: 'Sponsored',
    viewOffer: 'View Offer',
    viewCart: 'View Cart',
    addToCart: 'Add to Cart',
    checkout: 'Checkout',
    back: 'Back',
    cancel: 'Cancel',
    confirm: 'Confirm',
    retry: 'Retry',
    offlineBanner: 'You are offline. Cached show guidance and tickets remain available.',
    demoLabel: 'Prototype · Simulated flow',
    save: 'Save',
    saved: 'Saved',
    tickets: 'Tickets',
    orders: 'Orders',
    rewards: 'Rewards',
    snacksDrinks: 'Snacks & Drinks',
    merchandise: 'Merchandise',
    leaveShow: 'Leave Show',
    exitShow: 'Exit Show',
    helpDesk: 'Help Desk',
    settings: 'Settings',
  },
  ar: {
    home: 'الرئيسية',
    explore: 'استكشاف',
    lightShow: 'عرض الضوء',
    shop: 'المتجر',
    wallet: 'المحفظة',
    dayMode: 'نهاري',
    nightMode: 'ليلي',
    autoMode: 'تلقائي',
    joinLightShow: 'انضم لعرض الضوء',
    lineup: 'البرنامج',
    shopSnacks: 'وجبات خفيفة',
    bookTickets: 'احجز تذاكر',
    venueMap: 'خريطة الموقع',
    nextUp: 'التالي',
    announcements: 'تحديثات التشغيل',
    sponsored: 'إعلان مدعوم',
    viewOffer: 'عرض العرض',
    viewCart: 'عرض السلة',
    addToCart: 'أضف إلى السلة',
    checkout: 'إتمام الطلب',
    back: 'رجوع',
    cancel: 'إلغاء',
    confirm: 'تأكيد',
    retry: 'إعادة المحاولة',
    offlineBanner: 'أنت غير متصل. تبقى التذاكر وإرشادات العرض المحفوظة متاحة.',
    demoLabel: 'نموذج أولي · تدفق محاكى',
    save: 'حفظ',
    saved: 'محفوظ',
    tickets: 'التذاكر',
    orders: 'الطلبات',
    rewards: 'المكافآت',
    snacksDrinks: 'مأكولات ومشروبات',
    merchandise: 'منتجات',
    leaveShow: 'مغادرة العرض',
    exitShow: 'خروج',
    helpDesk: 'مركز المساعدة',
    settings: 'الإعدادات',
  },
};

export function tr(locale: Locale, key: string): string {
  return TRANSLATIONS[locale][key] ?? TRANSLATIONS.en[key] ?? key;
}

export function formatCurrency(amount: number, locale: Locale): string {
  try {
    return new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

export function formatTimeLabel(time24: string, locale: Locale): string {
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return time24;
  const d = new Date();
  d.setHours(h, m, 0, 0);
  try {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
  } catch {
    return time24;
  }
}
