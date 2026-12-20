import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  BellOff,
  Calendar,
  Check,
  Clock,
  MapPin,
  Minus,
  Plus,
  QrCode,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  EventSummary,
  Locale,
  OrderRecord,
  PickupSlot,
  ProductItem,
  RewardCoupon,
  ScheduleItem,
  TicketRecord,
} from '../../types/app';
import { formatCurrency, formatTimeLabel } from '../../utils/i18n';
import { Button, StatusBadge } from './Primitives';

/* ── EventHero (Rounded anchor bento tile, spans columns cleanly) ─── */
export const EventHero: React.FC<{
  event: EventSummary;
  onJoinShow: () => void;
  ctaLabel: string;
  className?: string;
}> = ({ event, onJoinShow, ctaLabel, className = '' }) => (
  <section
    aria-label="Featured event"
    className={`relative overflow-hidden rounded-[28px] min-h-[280px] lg:min-h-[380px] flex flex-col justify-end p-5 md:p-8 ${className}`}
    style={{ background: 'var(--surface-hero)' }}
  >
    <img
      src={event.image}
      alt={`${event.title} at ${event.venue}`}
      className="absolute inset-0 w-full h-full object-cover"
    />
    <div
      className="absolute inset-0"
      style={{
        background:
          'linear-gradient(180deg, rgba(16,11,17,0.14) 0%, rgba(16,11,17,0.42) 44%, rgba(16,11,17,0.92) 100%)',
      }}
    />

    <div className="relative z-10 text-white space-y-3 md:space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em]">
        <span
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full"
          style={{
            background: 'rgba(16,11,17,0.58)',
            border: '1px solid rgba(255,255,255,0.22)',
            backdropFilter: 'blur(10px)',
          }}
        >
          <span className="w-2 h-2 rounded-full bg-[#FBBF49]" />
          Live · {event.nextShowTime}
        </span>
        <span
          className="px-3 py-1.5 rounded-full text-white/90"
          style={{
            background: 'rgba(16,11,17,0.48)',
            border: '1px solid rgba(255,255,255,0.16)',
            backdropFilter: 'blur(10px)',
          }}
        >
          {event.dateLabel}
        </span>
      </div>

      <h2 className="font-display text-[32px] sm:text-[40px] md:text-[48px] font-bold leading-[1.02] tracking-[-0.03em] max-w-[600px]">
        {event.title}
      </h2>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
        <p className="text-[13.5px] md:text-[14px] text-white/85 flex items-center gap-1.5">
          <MapPin className="w-4 h-4 shrink-0 text-[#FFD480]" />
          <span className="truncate">
            {event.venue} · {event.nextShowTitle}
          </span>
        </p>

        <Button
          variant="inverse"
          className="w-full sm:w-auto sm:min-w-[196px] shrink-0"
          onClick={onJoinShow}
          icon={
            <span
              className="w-5 h-5 rounded-full flex items-center justify-center text-white"
              style={{ background: 'var(--brand-gradient)' }}
            >
              <Sparkles className="w-3 h-3" />
            </span>
          }
        >
          {ctaLabel}
        </Button>
      </div>
    </div>
  </section>
);

/* ── EventCard (Bento tile with optional featured asymmetric span) ── */
export const EventCard: React.FC<{
  event: EventSummary;
  locale: Locale;
  saved: boolean;
  onToggleSave: () => void;
  onOpen: () => void;
  featured?: boolean;
}> = ({ event, locale, saved, onToggleSave, onOpen, featured = false }) => {
  const statusTone =
    event.status === 'available' ? 'success' : event.status === 'low' ? 'caution' : 'error';
  const statusText =
    event.status === 'available'
      ? 'Available'
      : event.status === 'low'
        ? 'Few left'
        : 'Sold out';

  if (featured) {
    return (
      <article
        onClick={onOpen}
        className="sm:col-span-2 lg:col-span-2 lg:row-span-2 relative overflow-hidden rounded-[26px] min-h-[260px] lg:min-h-[360px] flex flex-col justify-end p-5 md:p-7 cursor-pointer group"
        style={{ background: 'var(--surface-hero)' }}
      >
        <img
          src={event.image}
          alt={event.title}
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(16,11,17,0.12) 0%, rgba(16,11,17,0.48) 50%, rgba(16,11,17,0.92) 100%)',
          }}
        />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSave();
          }}
          aria-label={saved ? `Remove ${event.title} from saved` : `Save ${event.title}`}
          className="absolute top-4 end-4 z-10 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer"
          style={{
            background: saved ? 'var(--primary)' : 'rgba(16,11,17,0.68)',
            color: '#FFFFFF',
          }}
        >
          {saved ? <Check className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
        </button>
        <div className="relative z-10 text-white space-y-2">
          <div className="flex items-center gap-2">
            <StatusBadge label={statusText} tone={statusTone} dot />
            <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/80">
              Featured · {event.category}
            </span>
          </div>
          <div className="flex items-end justify-between gap-3">
            <div>
              <h3 className="font-display text-[26px] md:text-[32px] font-bold leading-tight">
                {event.title}
              </h3>
              <p className="text-[13px] text-white/85 mt-0.5">
                {event.venue} · {event.dateLabel} · {formatTimeLabel(event.startTime, locale)}
              </p>
            </div>
            <span className="font-display text-[20px] font-bold tabular-nums shrink-0 text-[#FFD480]">
              {formatCurrency(event.priceFrom, locale)}
            </span>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="oc-bento-tile oc-bento-tile-interactive overflow-hidden flex flex-col">
      <div className="relative aspect-[16/10] cursor-pointer overflow-hidden" onClick={onOpen}>
        <img
          src={event.image}
          alt={event.title}
          className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.03]"
        />
        <div className="absolute top-3 start-3">
          <StatusBadge label={statusText} tone={statusTone} dot />
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSave();
          }}
          aria-label={saved ? `Remove ${event.title} from saved` : `Save ${event.title}`}
          className="absolute top-2.5 end-2.5 w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
          style={{
            background: saved ? 'var(--primary)' : 'rgba(16,11,17,0.68)',
            color: '#FFFFFF',
          }}
        >
          {saved ? <Check className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
        </button>
      </div>

      <button type="button" onClick={onOpen} className="w-full text-start p-4 cursor-pointer space-y-1.5 flex-1 flex flex-col justify-between">
        <div>
          <span className="oc-eyebrow">{event.category}</span>
          <div className="flex items-baseline justify-between gap-2 mt-0.5">
            <h3 className="font-display text-[17px] font-bold leading-snug" style={{ color: 'var(--text)' }}>
              {event.title}
            </h3>
            <span
              className="font-display text-[15px] font-bold tabular-nums shrink-0"
              style={{ color: 'var(--primary-ink)' }}
            >
              {formatCurrency(event.priceFrom, locale)}
            </span>
          </div>
        </div>
        <p className="text-[12.5px] flex flex-wrap items-center gap-x-2 gap-y-0.5" style={{ color: 'var(--text-secondary)' }}>
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            {event.venue}
          </span>
          <span className="inline-flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            {event.dateLabel}
          </span>
        </p>
      </button>
    </article>
  );
};

/* ── ScheduleRow (Pure typographic timeline ledger row) ───────────── */
export const ScheduleRow: React.FC<{
  item: ScheduleItem;
  locale: Locale;
  saved: boolean;
  onToggleSave: () => void;
}> = ({ item, locale, saved, onToggleSave }) => {
  const statusBadge =
    item.status === 'delayed'
      ? { label: 'Delayed', tone: 'caution' as const }
      : item.status === 'cancelled'
        ? { label: 'Cancelled', tone: 'error' as const }
        : item.status === 'live'
          ? { label: 'Live now', tone: 'primary' as const }
          : null;

  return (
    <div
      className="flex items-start gap-4 py-4"
      style={{
        borderBottom: '1px solid var(--border)',
        opacity: item.status === 'cancelled' ? 0.68 : 1,
      }}
    >
      <div className="min-w-[68px] shrink-0">
        <p
          className={`font-display text-[18px] font-bold leading-none tabular-nums ${
            item.status === 'cancelled' ? 'line-through' : ''
          }`}
          style={{ color: 'var(--text)' }}
        >
          {formatTimeLabel(item.time, locale)}
        </p>
        <p className="text-[11px] mt-1 font-medium tabular-nums" style={{ color: 'var(--text-muted)' }}>
          – {item.endTime}
        </p>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 mb-0.5">
          <p
            className={`font-display text-[17px] font-bold leading-snug ${
              item.status === 'cancelled' ? 'line-through' : ''
            }`}
            style={{ color: 'var(--text)' }}
          >
            {item.title}
          </p>
          {statusBadge && <StatusBadge label={statusBadge.label} tone={statusBadge.tone} />}
        </div>
        <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
          {item.artist} · {item.stage}
        </p>
        {item.delayNote && (
          <p
            className="text-[12px] font-semibold mt-1 flex items-start gap-1.5"
            style={{
              color: item.status === 'cancelled' ? 'var(--error-ink)' : 'var(--caution-ink)',
            }}
          >
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>{item.delayNote}</span>
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={onToggleSave}
        disabled={item.status === 'cancelled'}
        aria-label={saved ? `Remove reminder for ${item.title}` : `Set reminder for ${item.title}`}
        aria-pressed={saved}
        className="w-[42px] h-[42px] rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-35 transition-colors"
        style={{
          color: saved ? 'var(--primary-ink)' : 'var(--text-muted)',
          background: saved ? 'var(--primary-soft)' : 'transparent',
        }}
      >
        {saved ? <Bell className="w-[18px] h-[18px]" /> : <BellOff className="w-[18px] h-[18px]" />}
      </button>
    </div>
  );
};

/* ── ProductCard (Bento tile with optional wide featured span) ────── */
export const ProductCard: React.FC<{
  product: ProductItem;
  locale: Locale;
  onOpen: () => void;
  onQuickAdd: () => void;
  featured?: boolean;
}> = ({ product, locale, onOpen, onQuickAdd, featured = false }) => {
  const soldOut = product.stock === 'sold-out';

  if (featured) {
    return (
      <article className="col-span-2 oc-bento-tile oc-bento-tile-interactive overflow-hidden grid grid-cols-1 sm:grid-cols-2">
        <button
          type="button"
          onClick={onOpen}
          className="relative aspect-[16/10] sm:aspect-auto sm:min-h-[210px] w-full cursor-pointer text-start overflow-hidden block"
        >
          <img
            src={product.image}
            alt={product.name}
            className={`w-full h-full object-cover transition-transform duration-300 hover:scale-[1.04] ${
              soldOut ? 'grayscale opacity-60' : ''
            }`}
          />
          <div className="absolute top-3 start-3">
            <StatusBadge
              label={soldOut ? 'Sold out' : product.stock === 'low-stock' ? 'Low stock' : 'Popular'}
              tone={soldOut ? 'error' : product.stock === 'low-stock' ? 'caution' : 'primary'}
            />
          </div>
        </button>
        <div className="p-5 flex flex-col justify-between gap-3">
          <button type="button" onClick={onOpen} className="text-start cursor-pointer space-y-1.5">
            <span className="oc-eyebrow">{product.stall}</span>
            <h3 className="font-display text-[21px] font-bold leading-tight" style={{ color: 'var(--text)' }}>
              {product.name}
            </h3>
            <p className="text-[13px] line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
              {product.description}
            </p>
          </button>
          <div className="flex items-center justify-between gap-3">
            <span className="font-display text-[20px] font-bold tabular-nums" style={{ color: 'var(--text)' }}>
              {formatCurrency(product.price, locale)}
            </span>
            <button
              type="button"
              disabled={soldOut}
              onClick={onQuickAdd}
              className="min-h-[42px] px-4 rounded-full text-[13px] font-bold cursor-pointer disabled:opacity-40 flex items-center gap-1.5"
              style={{
                background: 'var(--cta-bg)',
                color: 'var(--cta-text)',
              }}
            >
              <Plus className="w-4 h-4" />
              <span>{soldOut ? 'Sold out' : 'Add'}</span>
            </button>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="oc-bento-tile oc-bento-tile-interactive overflow-hidden flex flex-col justify-between">
      <div>
        <button
          type="button"
          onClick={onOpen}
          className="relative aspect-[4/3] w-full cursor-pointer text-start overflow-hidden block"
        >
          <img
            src={product.image}
            alt={product.name}
            className={`w-full h-full object-cover transition-transform duration-300 hover:scale-[1.04] ${
              soldOut ? 'grayscale opacity-60' : ''
            }`}
          />
          {(soldOut || product.stock === 'low-stock') && (
            <div className="absolute top-2.5 start-2.5">
              <StatusBadge
                label={soldOut ? 'Sold out' : 'Low stock'}
                tone={soldOut ? 'error' : 'caution'}
              />
            </div>
          )}
        </button>

        <button type="button" onClick={onOpen} className="text-start cursor-pointer w-full px-3.5 pt-3">
          <h3 className="font-display text-[15px] font-bold leading-snug line-clamp-2" style={{ color: 'var(--text)' }}>
            {product.name}
          </h3>
          <p className="text-[12px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {product.stall}
          </p>
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 px-3.5 pb-3.5 pt-2.5">
        <span className="font-display text-[16px] font-bold tabular-nums" style={{ color: 'var(--text)' }}>
          {formatCurrency(product.price, locale)}
        </span>
        <button
          type="button"
          disabled={soldOut}
          onClick={onQuickAdd}
          aria-label={`Add ${product.name}`}
          className="min-h-[36px] px-3 rounded-full text-[12px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 transition-transform active:scale-95"
          style={{
            background: soldOut ? 'transparent' : 'var(--cta-bg)',
            color: soldOut ? 'var(--text-muted)' : 'var(--cta-text)',
            border: soldOut ? '1px solid var(--border-strong)' : 'none',
          }}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{soldOut ? 'Out' : 'Add'}</span>
        </button>
      </div>
    </article>
  );
};

/* ── QuantityStepper ──────────────────────────────────────────────── */
export const QuantityStepper: React.FC<{
  value: number;
  min?: number;
  max?: number;
  onChange: (next: number) => void;
  label?: string;
}> = ({ value, min = 1, max = 10, onChange, label = 'Quantity' }) => (
  <div
    className="inline-flex items-center gap-1"
    style={{ borderBottom: '1.5px solid var(--border-strong)' }}
    aria-label={label}
  >
    <button
      type="button"
      onClick={() => onChange(Math.max(min, value - 1))}
      disabled={value <= min}
      aria-label="Decrease quantity"
      className="w-9 h-9 flex items-center justify-center cursor-pointer disabled:opacity-35"
      style={{ color: 'var(--text)' }}
    >
      <Minus className="w-4 h-4" />
    </button>
    <span className="font-display min-w-[26px] text-center text-[16px] font-bold tabular-nums" style={{ color: 'var(--text)' }}>
      {value}
    </span>
    <button
      type="button"
      onClick={() => onChange(Math.min(max, value + 1))}
      disabled={value >= max}
      aria-label="Increase quantity"
      className="w-9 h-9 flex items-center justify-center cursor-pointer disabled:opacity-35"
      style={{ color: 'var(--text)' }}
    >
      <Plus className="w-4 h-4" />
    </button>
  </div>
);

/* ── CartBar ──────────────────────────────────────────────────────── */
export const CartBar: React.FC<{
  count: number;
  total: number;
  locale: Locale;
  onClick: () => void;
  ctaLabel: string;
}> = ({ count, total, locale, onClick, ctaLabel }) => {
  if (count === 0) return null;
  return (
    <div className="px-[var(--gutter)] pb-2.5 pt-1.5 shrink-0" style={{ background: 'var(--bg)' }}>
      <button
        type="button"
        onClick={onClick}
        className="w-full max-w-[640px] mx-auto min-h-[54px] px-5 rounded-full flex items-center justify-between gap-3 cursor-pointer active:scale-[0.99] transition-transform text-white"
        style={{
          background: 'var(--brand-gradient)',
          boxShadow: '0 8px 24px var(--primary-glow)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <span
            className="w-6 h-6 rounded-full flex items-center justify-center text-[12px] font-extrabold"
            style={{ background: 'rgba(255,255,255,0.22)' }}
          >
            {count}
          </span>
          <span className="text-[14px] font-bold">{ctaLabel}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-display text-[16px] font-bold tabular-nums">
            {formatCurrency(total, locale)}
          </span>
          <ShoppingBag className="w-4 h-4" />
        </div>
      </button>
    </div>
  );
};

/* ── PickupSlotCard (Borderless hairline row) ─────────────────────── */
export const PickupSlotCard: React.FC<{
  slot: PickupSlot;
  selected: boolean;
  conflictTitle?: string;
  recommended?: boolean;
  onSelect: () => void;
}> = ({ slot, selected, conflictTitle, recommended, onSelect }) => {
  const soldOut = slot.status === 'sold-out';
  return (
    <button
      type="button"
      disabled={soldOut}
      onClick={onSelect}
      className="w-full py-4 ps-3 text-start cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
      style={{
        borderBottom: '1px solid var(--border)',
        borderInlineStart: selected
          ? '3px solid var(--primary)'
          : conflictTitle
            ? '3px solid var(--caution)'
            : '3px solid transparent',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock
            className="w-4 h-4"
            style={{ color: selected ? 'var(--primary-ink)' : 'var(--text-muted)' }}
          />
          <span className="font-display text-[17px] font-bold tabular-nums" style={{ color: 'var(--text)' }}>
            {slot.label}
          </span>
        </div>
        {soldOut ? (
          <StatusBadge label="Sold out" tone="error" />
        ) : recommended ? (
          <StatusBadge label="Recommended" tone="success" />
        ) : slot.status === 'filling' ? (
          <StatusBadge label="Filling fast" tone="caution" />
        ) : (
          <StatusBadge label="Available" tone="neutral" />
        )}
      </div>
      <p className="text-[12px] mt-1" style={{ color: 'var(--text-secondary)' }}>
        {slot.stall} · Express pickup counter
      </p>
      {conflictTitle && !soldOut && (
        <p
          className="text-[12px] font-semibold mt-1.5 flex items-center gap-1"
          style={{ color: 'var(--caution-ink)' }}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>Overlaps with saved show: {conflictTitle}</span>
        </p>
      )}
    </button>
  );
};

/* ── TicketCard (Borderless editorial stub row) ───────────────────── */
export const TicketCard: React.FC<{
  ticket: TicketRecord;
  onOpen: () => void;
}> = ({ ticket, onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    className="w-full py-4 text-start cursor-pointer group"
    style={{ borderBottom: '1px dashed var(--border-strong)' }}
  >
    <div className="flex items-start justify-between gap-3 mb-1.5">
      <div className="min-w-0">
        <span className="oc-eyebrow">{ticket.tierName} · ×{ticket.quantity}</span>
        <h3 className="font-display text-[20px] font-bold leading-tight mt-0.5 truncate" style={{ color: 'var(--text)' }}>
          {ticket.eventTitle}
        </h3>
      </div>
      <StatusBadge
        label={ticket.status === 'valid' ? 'Active' : ticket.status === 'used' ? 'Used' : 'Expired'}
        tone={ticket.status === 'valid' ? 'success' : 'neutral'}
        dot
      />
    </div>
    <div className="flex items-center justify-between pt-2 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
      <span>{ticket.dateLabel}</span>
      <span className="inline-flex items-center gap-1 font-bold" style={{ color: 'var(--primary-ink)' }}>
        <QrCode className="w-4 h-4" />
        View QR →
      </span>
    </div>
  </button>
);

/* ── QRPass (Pure high-contrast white backing strictly for scanning) */
export const QRPass: React.FC<{
  value: string;
  label: string;
  sublabel?: string;
  isDemo?: boolean;
  size?: number;
}> = ({ value, label, sublabel, isDemo = true, size = 192 }) => (
  <div
    className="p-6 flex flex-col items-center text-center rounded-[12px]"
    style={{
      background: '#FFFFFF',
      color: '#1D1412',
      border: '1px solid #E8DDD4',
    }}
  >
    <div className="p-2 bg-white mb-3">
      <QRCodeSVG value={value} size={size} level="M" fgColor="#1D1412" bgColor="#FFFFFF" />
    </div>
    <p className="text-[15px] font-extrabold tracking-wider font-mono text-[#1D1412]">{label}</p>
    {sublabel && <p className="text-[12px] mt-1 text-[#695751]">{sublabel}</p>}
    {isDemo && (
      <span className="mt-3 text-[11px] font-bold uppercase tracking-wide text-[#845100]">
        Demo token · Not validated by live vendor portal
      </span>
    )}
  </div>
);

/* ── OrderTimeline ────────────────────────────────────────────────── */
export const OrderTimeline: React.FC<{ status: OrderRecord['status'] }> = ({ status }) => {
  const steps: { id: OrderRecord['status']; label: string }[] = [
    { id: 'reserved', label: 'Reserved' },
    { id: 'preparing', label: 'Preparing' },
    { id: 'ready', label: 'Ready' },
    { id: 'collected', label: 'Collected' },
  ];

  if (status === 'cancelled' || status === 'expired') {
    return (
      <div
        className="py-2 ps-3 text-[13px] font-semibold"
        style={{ borderInlineStart: '3px solid var(--error)', color: 'var(--error-ink)' }}
      >
        Order {status === 'cancelled' ? 'cancelled' : 'expired'}. Visit the stall Help Desk for support.
      </div>
    );
  }

  const currentIdx = steps.findIndex((s) => s.id === status);
  return (
    <div className="grid grid-cols-4 gap-2" aria-label={`Order status: ${status}`}>
      {steps.map((s, idx) => {
        const done = idx <= currentIdx;
        const active = idx === currentIdx;
        return (
          <div key={s.id} className="flex flex-col gap-1.5">
            <div
              className="w-full h-[3px]"
              style={{
                background: done
                  ? active
                    ? 'var(--success)'
                    : 'var(--primary)'
                  : 'var(--border)',
              }}
            />
            <span
              className={`text-[11px] uppercase tracking-wider ${active ? 'font-bold' : 'font-medium'}`}
              style={{ color: done ? 'var(--text)' : 'var(--text-muted)' }}
            >
              {s.label}
            </span>
          </div>
        );
      })}
    </div>
  );
};

/* ── SponsorCard (Tonal Bento Banner) ─────────────────────────────── */
export const SponsorCard: React.FC<{
  sponsor: string;
  title: string;
  offer: string;
  onViewOffer: () => void;
}> = ({ sponsor, title, offer, onViewOffer }) => (
  <div className="oc-bento-muted p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 relative overflow-hidden">
    <div
      className="absolute inset-y-0 start-0 w-1.5"
      style={{ background: 'var(--brand-gradient)' }}
    />
    <div className="space-y-1 ps-2">
      <div className="flex items-center gap-2">
        <StatusBadge label="Sponsored" tone="caution" />
        <span className="oc-eyebrow">{sponsor}</span>
      </div>
      <h3 className="font-display text-[20px] md:text-[22px] font-bold leading-tight" style={{ color: 'var(--text)' }}>
        {title}
      </h3>
      <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
        {offer}
      </p>
    </div>
    <Button
      variant="secondary"
      size="md"
      className="shrink-0 self-start sm:self-center"
      onClick={onViewOffer}
      icon={<ArrowUpRight className="w-4 h-4" />}
    >
      View Offer
    </Button>
  </div>
);

/* ── CouponCard (Pure typographic ledger row) ─────────────────────── */
export const CouponCard: React.FC<{
  coupon: RewardCoupon;
  onSave: () => void;
  onRedeem: () => void;
}> = ({ coupon, onSave, onRedeem }) => (
  <div className="py-5 space-y-2" style={{ borderBottom: '1px solid var(--border)' }}>
    <div className="flex items-center justify-between gap-2">
      <span className="oc-eyebrow" style={{ color: coupon.kind === 'sponsor' ? 'var(--accent-ink)' : 'var(--primary-ink)' }}>
        {coupon.kind === 'sponsor' ? 'Sponsored' : 'Event perk'} · {coupon.sponsor}
      </span>
      <StatusBadge
        label={
          coupon.status === 'redeemed'
            ? 'Redeemed'
            : coupon.status === 'saved'
              ? 'Saved'
              : 'Available'
        }
        tone={coupon.status === 'redeemed' ? 'neutral' : coupon.status === 'saved' ? 'success' : 'caution'}
      />
    </div>
    <h3 className="font-display text-[20px] font-bold leading-snug" style={{ color: 'var(--text)' }}>
      {coupon.title}
    </h3>
    <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
      {coupon.offer}
    </p>
    <p className="text-[11.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
      Expires {coupon.expires} · {coupon.terms}
    </p>
    <div className="pt-2 flex items-center justify-between gap-3">
      <span className="font-mono text-[13px] font-bold tracking-wider" style={{ color: 'var(--text)' }}>
        {coupon.code}
      </span>
      {coupon.status === 'available' ? (
        <Button size="sm" variant="secondary" onClick={onSave}>
          Save Offer
        </Button>
      ) : coupon.status === 'saved' ? (
        <Button size="sm" onClick={onRedeem}>
          Claim Now
        </Button>
      ) : (
        <span className="text-[12px] font-semibold" style={{ color: 'var(--text-muted)' }}>
          Completed
        </span>
      )}
    </div>
  </div>
);
