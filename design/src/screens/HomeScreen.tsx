import React from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  Coffee,
  Map,
  Sparkles,
  Ticket,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SCHEDULE_ITEMS } from '../data/mockData';
import { AppBar } from '../components/ui/AppBar';
import { EventHero, ScheduleRow, SponsorCard } from '../components/ui/Cards';
import { Banner, StatusBadge } from '../components/ui/Primitives';
import { tr } from '../utils/i18n';

export const HomeScreen: React.FC = () => {
  const {
    activeEvent,
    setActiveTab,
    setExploreSubTab,
    setWalletSubTab,
    pushOverlay,
    savedScheduleIds,
    toggleSavedSchedule,
    announcements,
    isOfflineSimulated,
    connectionHealth,
    settings,
    setShowStage,
  } = useApp();

  const locale = settings.locale;
  const offline = isOfflineSimulated || connectionHealth === 'offline';
  const nextShow = SCHEDULE_ITEMS[1] ?? SCHEDULE_ITEMS[0];

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar showEventSelector />

      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6 pb-10 oc-animate-in">
        <div className="oc-container space-y-4">
          {offline && (
            <Banner tone="caution" compact message={tr(locale, 'offlineBanner')} />
          )}

          {/* ── ROW 1: Asymmetric Hero Bento (8 + 4 stacked) ─────── */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <EventHero
              event={activeEvent}
              className="lg:col-span-8 lg:row-span-2"
              ctaLabel={tr(locale, 'joinLightShow')}
              onJoinShow={() => {
                setShowStage('lobby');
                setActiveTab('show');
              }}
            />

            {/* Countdown / Cue Tile */}
            <button
              type="button"
              onClick={() => {
                setShowStage('lobby');
                setActiveTab('show');
              }}
              className="lg:col-span-4 rounded-[26px] p-5 md:p-6 text-white text-start flex flex-col justify-between gap-4 cursor-pointer transition-transform active:scale-[0.99] relative overflow-hidden"
              style={{
                background: 'linear-gradient(145deg, #E0432D 0%, #B83124 55%, #4A1B27 100%)',
              }}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/85 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Show time
                </span>
                <ArrowUpRight className="w-4 h-4 text-white/85" />
              </div>
              <div>
                <p className="font-display text-[40px] md:text-[46px] font-bold leading-none tabular-nums">
                  {activeEvent.nextShowTime}
                </p>
                <p className="text-[13px] text-white/85 mt-1.5">
                  {activeEvent.stage} · Guest-ready
                </p>
              </div>
            </button>

            {/* Spotlight Up-Next Tile */}
            <button
              type="button"
              onClick={() => {
                setExploreSubTab('schedule');
                setActiveTab('explore');
              }}
              className="lg:col-span-4 oc-bento-tint-amber oc-bento-tile-interactive p-5 md:p-6 text-start flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center justify-between w-full">
                <StatusBadge label={`At ${nextShow.time}`} tone="caution" dot />
                <ArrowUpRight className="w-4 h-4" style={{ color: 'var(--accent-ink)' }} />
              </div>
              <div>
                <p className="font-display text-[20px] font-bold leading-tight" style={{ color: 'var(--text)' }}>
                  {nextShow.title}
                </p>
                <p className="text-[13px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {nextShow.artist} · {nextShow.stage}
                </p>
              </div>
            </button>
          </div>

          {/* ── ROW 2: Asymmetric Quick Action Bento (4 + 3 + 3 + 2) ─ */}
          <section aria-label="Quick actions" className="grid grid-cols-2 lg:grid-cols-12 gap-4">
            <button
              type="button"
              onClick={() => {
                setExploreSubTab('schedule');
                setActiveTab('explore');
              }}
              className="col-span-2 lg:col-span-4 oc-bento-dark p-5 text-start flex items-center justify-between gap-3 cursor-pointer transition-transform active:scale-[0.99]"
            >
              <div className="flex items-center gap-3.5">
                <CalendarClock className="w-6 h-6 shrink-0" />
                <div>
                  <p className="font-display text-[18px] font-bold leading-tight">
                    {tr(locale, 'lineup')}
                  </p>
                  <p className="text-[12px] opacity-75 mt-0.5">
                    3 stages · Live delay alerts
                  </p>
                </div>
              </div>
              <ArrowUpRight className="w-5 h-5 opacity-75 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('shop')}
              className="lg:col-span-3 oc-bento-tint-coral oc-bento-tile-interactive p-5 text-start flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center justify-between w-full">
                <Coffee className="w-5 h-5" style={{ color: 'var(--primary-ink)' }} />
                <ArrowUpRight className="w-4 h-4" style={{ color: 'var(--primary-ink)' }} />
              </div>
              <div>
                <p className="font-display text-[17px] font-bold" style={{ color: 'var(--text)' }}>
                  {tr(locale, 'shopSnacks')}
                </p>
                <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                  Skip the queue
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => pushOverlay({ type: 'event-detail', eventId: activeEvent.id })}
              className="lg:col-span-3 oc-bento-tile oc-bento-tile-interactive p-5 text-start flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center justify-between w-full">
                <Ticket className="w-5 h-5" style={{ color: 'var(--text)' }} />
                <ArrowUpRight className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
              </div>
              <div>
                <p className="font-display text-[17px] font-bold" style={{ color: 'var(--text)' }}>
                  {tr(locale, 'bookTickets')}
                </p>
                <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                  From ${activeEvent.priceFrom}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setExploreSubTab('map');
                setActiveTab('explore');
              }}
              className="col-span-2 lg:col-span-2 oc-bento-tint-success oc-bento-tile-interactive p-5 text-start flex flex-row lg:flex-col items-center lg:items-start justify-between gap-3 cursor-pointer"
            >
              <Map className="w-5 h-5 shrink-0" style={{ color: 'var(--success-ink)' }} />
              <div>
                <p className="font-display text-[17px] font-bold leading-tight" style={{ color: 'var(--text)' }}>
                  {tr(locale, 'venueMap')}
                </p>
                <p className="text-[12px] lg:hidden" style={{ color: 'var(--text-secondary)' }}>
                  Exits &amp; stalls
                </p>
              </div>
            </button>
          </section>

          {/* ── ROW 3: Schedule (7) + Operational Updates (5) ────── */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <section
              aria-labelledby="next-up-heading"
              className="lg:col-span-7 oc-bento-tile p-5 md:p-6"
            >
              <div className="flex items-baseline justify-between mb-2">
                <h2
                  id="next-up-heading"
                  className="font-display text-[22px] font-bold"
                  style={{ color: 'var(--text)' }}
                >
                  {tr(locale, 'nextUp')}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setExploreSubTab('schedule');
                    setActiveTab('explore');
                  }}
                  className="text-[13px] font-bold cursor-pointer"
                  style={{ color: 'var(--primary-ink)' }}
                >
                  Timeline →
                </button>
              </div>
              <div>
                {SCHEDULE_ITEMS.slice(0, 3).map((item) => (
                  <ScheduleRow
                    key={item.id}
                    item={item}
                    locale={locale}
                    saved={savedScheduleIds.includes(item.id)}
                    onToggleSave={() => toggleSavedSchedule(item.id)}
                  />
                ))}
              </div>
            </section>

            <section
              aria-labelledby="updates-heading"
              className="lg:col-span-5 oc-bento-muted p-5 md:p-6"
            >
              <div className="flex items-baseline justify-between mb-3">
                <h2
                  id="updates-heading"
                  className="font-display text-[22px] font-bold"
                  style={{ color: 'var(--text)' }}
                >
                  {tr(locale, 'announcements')}
                </h2>
                <button
                  type="button"
                  onClick={() => pushOverlay({ type: 'notifications' })}
                  className="text-[13px] font-bold cursor-pointer"
                  style={{ color: 'var(--primary-ink)' }}
                >
                  All →
                </button>
              </div>
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {announcements.map((a) => (
                  <article key={a.id} className="py-3.5 first:pt-1 last:pb-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          background:
                            a.severity === 'caution'
                              ? 'var(--caution)'
                              : a.severity === 'success'
                                ? 'var(--success)'
                                : 'var(--primary)',
                        }}
                      />
                      <span className="oc-eyebrow tabular-nums">{a.timestamp}</span>
                    </div>
                    <h3 className="font-display text-[15px] font-bold leading-snug" style={{ color: 'var(--text)' }}>
                      {a.title}
                    </h3>
                    <p className="text-[12.5px] leading-snug mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {a.body}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          </div>

          {/* ── ROW 4: Full-span Sponsored Bento Banner ─────────── */}
          <section aria-label="Sponsored offer">
            <SponsorCard
              sponsor="NordRail Express"
              title="20% off post-show shuttle return"
              offer="Available after 21:30 from Gate A bus loop. Saved manually in Wallet — no pop-ups."
              onViewOffer={() => {
                setWalletSubTab('rewards');
                setActiveTab('wallet');
              }}
            />
          </section>
        </div>
      </main>
    </div>
  );
};
