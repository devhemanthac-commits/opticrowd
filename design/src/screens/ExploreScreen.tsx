import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  Calendar,
  CheckCircle2,
  Coffee,
  DoorOpen,
  HelpCircle,
  MapPin,
  Navigation,
  ShoppingBag,
  Sparkles,
  Ticket,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { EVENTS, SCHEDULE_ITEMS, VENUE_POIS } from '../data/mockData';
import { AppBar } from '../components/ui/AppBar';
import { EventCard, QuantityStepper, ScheduleRow } from '../components/ui/Cards';
import {
  Banner,
  Button,
  EmptyState,
  FilterChips,
  SearchBar,
  SegmentedControl,
  StatusBadge,
} from '../components/ui/Primitives';
import { formatCurrency } from '../utils/i18n';
import { VenuePOI } from '../types/app';

const POI_ICON: Record<VenuePOI['kind'], React.ElementType> = {
  stage: Sparkles,
  snacks: Coffee,
  merch: ShoppingBag,
  help: HelpCircle,
  washroom: Users,
  exit: DoorOpen,
};

/* ── Main Explore Tab ─────────────────────────────────────────────── */
export const ExploreScreen: React.FC = () => {
  const {
    exploreSubTab,
    setExploreSubTab,
    savedEventIds,
    toggleSavedEvent,
    savedScheduleIds,
    toggleSavedSchedule,
    pushOverlay,
    settings,
  } = useApp();

  const locale = settings.locale;
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | 'upcoming' | 'saved'>('all');
  const [category, setCategory] = useState<'All' | 'Light Show' | 'Music' | 'Family'>('All');
  const [selectedPoiId, setSelectedPoiId] = useState<string>(VENUE_POIS[0].id);

  const filteredEvents = useMemo(() => {
    return EVENTS.filter((ev) => {
      if (scope === 'saved' && !savedEventIds.includes(ev.id)) return false;
      if (scope === 'upcoming' && ev.status === 'sold-out') return false;
      if (category !== 'All' && ev.category !== category) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          ev.title.toLowerCase().includes(q) ||
          ev.venue.toLowerCase().includes(q) ||
          ev.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [scope, category, query, savedEventIds]);

  const selectedPoi = VENUE_POIS.find((p) => p.id === selectedPoiId) ?? VENUE_POIS[0];

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Explore" />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6 pb-8 oc-animate-in">
        <div className="oc-container space-y-4 md:space-y-5">
        <SegmentedControl
          value={exploreSubTab}
          onChange={setExploreSubTab}
          options={[
            { id: 'events', label: 'Events' },
            { id: 'schedule', label: 'Schedule' },
            { id: 'map', label: 'Venue Map' },
          ]}
        />

        {exploreSubTab === 'events' && (
          <div className="space-y-3.5">
            <SearchBar
              value={query}
              onChange={setQuery}
              placeholder="Search events, venues, or categories"
            />
            <FilterChips
              options={[
                { id: 'all', label: 'All', count: EVENTS.length },
                { id: 'upcoming', label: 'Available' },
                { id: 'saved', label: 'Saved', count: savedEventIds.length },
              ]}
              selected={scope}
              onSelect={setScope}
            />
            <FilterChips
              options={[
                { id: 'All', label: 'All types' },
                { id: 'Light Show', label: 'Light Show' },
                { id: 'Music', label: 'Music' },
                { id: 'Family', label: 'Family' },
              ]}
              selected={category}
              onSelect={setCategory}
              ariaLabel="Event categories"
            />

            {filteredEvents.length === 0 ? (
              <EmptyState
                icon={<Calendar className="w-6 h-6" />}
                title="No matching events"
                description="Try clearing your search or switching back to All events."
                actionLabel="Reset filters"
                onAction={() => {
                  setQuery('');
                  setScope('all');
                  setCategory('All');
                }}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredEvents.map((ev, idx) => (
                  <EventCard
                    key={ev.id}
                    event={ev}
                    locale={locale}
                    featured={idx === 0 && filteredEvents.length >= 2}
                    saved={savedEventIds.includes(ev.id)}
                    onToggleSave={() => toggleSavedEvent(ev.id)}
                    onOpen={() => pushOverlay({ type: 'event-detail', eventId: ev.id })}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {exploreSubTab === 'schedule' && (
          <div className="space-y-4">
            <Banner
              tone="info"
              compact
              message="Opt-in reminders highlight conflicts when you reserve snack pickup slots."
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {SCHEDULE_ITEMS.map((item, idx) => (
                <div
                  key={item.id}
                  className={`oc-bento-tile px-5 ${idx === 0 ? 'md:col-span-2' : ''}`}
                >
                  <ScheduleRow
                    item={item}
                    locale={locale}
                    saved={savedScheduleIds.includes(item.id)}
                    onToggleSave={() => toggleSavedSchedule(item.id)}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {exploreSubTab === 'map' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:items-start">
            {/* Flat bento map tile */}
            <div className="lg:col-span-7 oc-bento-tile p-4 space-y-3">
              <svg
                viewBox="0 0 100 100"
                className="w-full h-60 rounded-[8px]"
                style={{ background: 'var(--surface-muted)' }}
                role="img"
                aria-label="Schematic venue map with stages, snacks, merchandise, help desk, washrooms, and exit"
              >
                {/* Paths */}
                <path
                  d="M50 88 L50 22 M50 46 L68 46 L82 62 M50 46 L22 44 M50 60 L42 60 M50 74 L26 74 M50 30 L74 30"
                  stroke="var(--border-strong)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  fill="none"
                />
                {/* Stage highlight */}
                <rect x="34" y="10" width="32" height="10" rx="4" fill="var(--primary-soft)" stroke="var(--primary)" strokeWidth="1" />
                <text x="50" y="16.5" textAnchor="middle" fontSize="4.2" fontWeight="700" fill="var(--primary-ink)">
                  NORTH BOWL STAGE
                </text>

                {VENUE_POIS.map((poi) => {
                  const active = poi.id === selectedPoiId;
                  const fill =
                    poi.kind === 'stage'
                      ? 'var(--primary)'
                      : poi.kind === 'snacks'
                        ? 'var(--caution)'
                        : poi.kind === 'exit'
                          ? 'var(--success)'
                          : poi.kind === 'help'
                            ? 'var(--error)'
                            : '#435066';
                  return (
                    <g
                      key={poi.id}
                      className="cursor-pointer"
                      onClick={() => setSelectedPoiId(poi.id)}
                    >
                      {active && (
                        <circle cx={poi.x} cy={poi.y} r="7.5" fill={fill} opacity="0.24" />
                      )}
                      <circle cx={poi.x} cy={poi.y} r={active ? 5 : 4} fill={fill} stroke="#FFFFFF" strokeWidth="1.2" />
                    </g>
                  );
                })}
              </svg>

              {/* Selected POI quick summary */}
              <div
                className="py-3 flex items-start justify-between gap-3"
                style={{ borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}
              >
                <div className="min-w-0">
                  <p className="text-[14px] font-bold" style={{ color: 'var(--text)' }}>
                    {selectedPoi.name}
                  </p>
                  <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {selectedPoi.directions}
                  </p>
                </div>
                <StatusBadge label={`${selectedPoi.walkMinutes} min`} tone="primary" />
              </div>
            </div>

            {/* Readable bento directory tile */}
            <section aria-label="Venue locations list" className="lg:col-span-5 oc-bento-muted p-4 md:p-5">
              <h3
                className="font-display text-[18px] font-bold pb-2"
                style={{ color: 'var(--text)', borderBottom: '1.5px solid var(--text)' }}
              >
                Accessible list &amp; directions
              </h3>
              {VENUE_POIS.map((poi) => {
                const Icon = POI_ICON[poi.kind];
                const active = poi.id === selectedPoiId;
                return (
                  <button
                    key={poi.id}
                    type="button"
                    onClick={() => setSelectedPoiId(poi.id)}
                    className="w-full py-3.5 ps-3 flex items-start gap-3 text-start cursor-pointer"
                    style={{
                      borderBottom: '1px solid var(--border)',
                      borderInlineStart: active ? '3px solid var(--primary)' : '3px solid transparent',
                    }}
                  >
                    <Icon
                      className="w-4 h-4 shrink-0 mt-1"
                      style={{ color: active ? 'var(--primary-ink)' : 'var(--text-muted)' }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-[15px] font-bold" style={{ color: 'var(--text)' }}>
                        {poi.name}
                      </p>
                      <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                        {poi.zone} · {poi.walkMinutes} min walk · Step-free
                      </p>
                    </div>
                    <Navigation className="w-4 h-4 shrink-0 mt-1" style={{ color: 'var(--text-muted)' }} />
                  </button>
                );
              })}
            </section>
          </div>
        )}
        </div>
      </main>
    </div>
  );
};

/* ── Event Detail Overlay ─────────────────────────────────────────── */
export const EventDetailScreen: React.FC<{ eventId: string }> = ({ eventId }) => {
  const { popOverlay, pushOverlay, settings } = useApp();
  const ev = EVENTS.find((e) => e.id === eventId) ?? EVENTS[0];
  const locale = settings.locale;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Event Details" onBack={popOverlay} />
      <main className="flex-1 overflow-y-auto oc-scroll pb-8">
        <div className="oc-container-narrow">
        <img src={ev.image} alt={ev.title} className="w-full h-52 sm:h-72 md:rounded-b-[20px] object-cover" />
        <div className="px-[var(--gutter)] py-4 md:py-6 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <StatusBadge label={ev.category} tone="primary" />
              <StatusBadge
                label={ev.status === 'sold-out' ? 'Sold out' : ev.status === 'low' ? 'Few left' : 'Available'}
                tone={ev.status === 'sold-out' ? 'error' : ev.status === 'low' ? 'caution' : 'success'}
                dot
              />
            </div>
            <h2 className="text-[24px] font-extrabold leading-tight">{ev.title}</h2>
            <p className="text-[13px] flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
              <MapPin className="w-4 h-4 shrink-0" />
              {ev.venue}, {ev.city} · {ev.dateLabel} · {ev.startTime}
            </p>
          </div>

          <p className="text-[14px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {ev.description}
          </p>

          <section
            className="py-4 space-y-2.5"
            style={{ borderTop: '1px solid var(--border)' }}
          >
            <h3 className="oc-eyebrow">Programme</h3>
            {ev.programme.map((p) => (
              <div key={p.time} className="flex items-start gap-3 text-[13px]">
                <span className="font-bold min-w-[46px]">{p.time}</span>
                <div>
                  <p className="font-semibold" style={{ color: 'var(--text)' }}>
                    {p.title}
                  </p>
                  <p style={{ color: 'var(--text-muted)' }}>{p.stage}</p>
                </div>
              </div>
            ))}
          </section>

          <section
            className="py-4 space-y-2"
            style={{ borderTop: '1px solid var(--border)' }}
          >
            <h3 className="oc-eyebrow flex items-center gap-2">
              <Accessibility className="w-4 h-4" style={{ color: 'var(--primary-ink)' }} />
              Accessibility
            </h3>
            <ul className="text-[13px] space-y-1.5 list-disc ps-5" style={{ color: 'var(--text-secondary)' }}>
              {ev.accessibility.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          <div className="pt-1">
            <Button
              fullWidth
              disabled={ev.status === 'sold-out'}
              icon={<Ticket className="w-4 h-4" />}
              onClick={() => pushOverlay({ type: 'booking', eventId: ev.id })}
            >
              {ev.status === 'sold-out'
                ? 'Sold Out'
                : `Book Tickets · From ${formatCurrency(ev.priceFrom, locale)}`}
            </Button>
            <p className="text-[11px] text-center mt-2" style={{ color: 'var(--text-muted)' }}>
              Prototype flow · booking and payment are clearly simulated.
            </p>
          </div>
        </div>
        </div>
      </main>
    </div>
  );
};

/* ── Ticket Booking Screen (Simulated Checkout) ───────────────────── */
export const BookingScreen: React.FC<{ eventId: string }> = ({ eventId }) => {
  const { popOverlay, replaceOverlay, createTicketOrder, settings, isOfflineSimulated } = useApp();
  const ev = EVENTS.find((e) => e.id === eventId) ?? EVENTS[0];
  const locale = settings.locale;
  const [tierId, setTierId] = useState(ev.ticketTiers[0].id);
  const [qty, setQty] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  const tier = ev.ticketTiers.find((t) => t.id === tierId) ?? ev.ticketTiers[0];
  const subtotal = tier.price * qty;

  const confirmBooking = () => {
    if (submitting || isOfflineSimulated) return;
    setSubmitting(true);
    window.setTimeout(() => {
      const tkt = createTicketOrder(ev.id, tier.id, qty);
      setSubmitting(false);
      replaceOverlay({ type: 'booking-confirm', ticketId: tkt.id });
    }, 650);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Book Tickets" onBack={popOverlay} />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6">
        <div className="oc-container-form space-y-4">
        <Banner
          tone="caution"
          compact
          title="Simulated prototype checkout"
          message="No real payment card is charged. This creates a demo ticket inside your Wallet."
        />

        {isOfflineSimulated && (
          <Banner
            tone="error"
            compact
            message="You are offline. Reconnect before confirming a simulated ticket order."
          />
        )}

        <section className="space-y-2.5">
          <h3 className="text-[15px] font-bold">Choose ticket type</h3>
          {ev.ticketTiers.map((t) => {
            const active = t.id === tierId;
            return (
              <button
                key={t.id}
                type="button"
                disabled={t.remaining === 0}
                onClick={() => setTierId(t.id)}
                className="w-full py-4 ps-3 text-start cursor-pointer disabled:opacity-45"
                style={{
                  borderBottom: '1px solid var(--border)',
                  borderInlineStart: active ? '3px solid var(--primary)' : '3px solid transparent',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] font-bold">{t.name}</span>
                  <span className="text-[15px] font-extrabold">
                    {formatCurrency(t.price, locale)}
                  </span>
                </div>
                <p className="text-[12px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                  {t.perks} · {t.remaining} left
                </p>
              </button>
            );
          })}
        </section>

        <div
          className="py-4 flex items-center justify-between"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <div>
            <p className="text-[15px] font-bold">Quantity</p>
            <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              Max 6 tickets per demo order
            </p>
          </div>
          <QuantityStepper value={qty} min={1} max={6} onChange={setQty} />
        </div>

        <div className="py-4 space-y-2 text-[14px]">
          <div className="flex justify-between" style={{ color: 'var(--text-secondary)' }}>
            <span>
              {tier.name} × {qty}
            </span>
            <span>{formatCurrency(subtotal, locale)}</span>
          </div>
          <div className="flex justify-between" style={{ color: 'var(--text-secondary)' }}>
            <span>Service fee</span>
            <span>{formatCurrency(0, locale)}</span>
          </div>
          <div
            className="flex justify-between pt-2 text-[16px] font-extrabold"
            style={{ borderTop: '1px solid var(--border)' }}
          >
            <span>Total (simulated)</span>
            <span>{formatCurrency(subtotal, locale)}</span>
          </div>
        </div>

        <Button
          fullWidth
          loading={submitting}
          disabled={isOfflineSimulated}
          onClick={confirmBooking}
        >
          Confirm Simulated Booking · {formatCurrency(subtotal, locale)}
        </Button>
        </div>
      </main>
    </div>
  );
};

/* ── Booking Confirmation Overlay ─────────────────────────────────── */
export const BookingConfirmScreen: React.FC<{ ticketId: string }> = ({ ticketId }) => {
  const { clearOverlays, pushOverlay, setActiveTab, setWalletSubTab } = useApp();
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Confirmed" onBack={clearOverlays} />
      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-6 flex flex-col justify-center">
        <div className="oc-container-form space-y-5">
        <div
          className="py-6 text-center space-y-3"
          style={{ borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}
        >
          <div
            className="w-14 h-14 rounded-full mx-auto flex items-center justify-center"
            style={{ background: 'var(--success-soft)', color: 'var(--success-ink)' }}
          >
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h2 className="text-[22px] font-extrabold">Demo Ticket Added</h2>
          <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Your simulated booking is saved inside Wallet → Tickets.
          </p>
        </div>

        <div className="space-y-2.5">
          <Button
            fullWidth
            onClick={() => {
              clearOverlays();
              setWalletSubTab('tickets');
              setActiveTab('wallet');
              pushOverlay({ type: 'ticket-detail', ticketId });
            }}
          >
            View Ticket QR Pass
          </Button>
          <Button
            fullWidth
            variant="outline"
            onClick={() => {
              clearOverlays();
              setActiveTab('home');
            }}
          >
            Return Home
          </Button>
        </div>
        </div>
      </main>
    </div>
  );
};
