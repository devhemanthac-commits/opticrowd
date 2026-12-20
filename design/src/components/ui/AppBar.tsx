import React, { useState } from 'react';
import { Bell, ChevronDown, Moon, Sparkles, Sun, User } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { EVENTS } from '../../data/mockData';
import { BackButton, ModalSheet } from './Primitives';
import { tr } from '../../utils/i18n';

interface AppBarProps {
  title?: string;
  showEventSelector?: boolean;
  onBack?: () => void;
  rightSlot?: React.ReactNode;
}

export const AppBar: React.FC<AppBarProps> = ({
  title,
  showEventSelector = false,
  onBack,
  rightSlot,
}) => {
  const {
    activeEvent,
    setActiveEventId,
    resolvedTheme,
    cycleTheme,
    unreadCount,
    pushOverlay,
    user,
    settings,
  } = useApp();
  const [selectorOpen, setSelectorOpen] = useState(false);

  return (
    <>
      <header
        className="shrink-0 z-20"
        style={{
          height: 'calc(var(--topbar-height) + var(--safe-top))',
          paddingTop: 'var(--safe-top)',
          background: 'var(--topbar-bg)',
          backdropFilter: 'blur(18px)',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div className="oc-container h-full flex items-center justify-between gap-2 px-[var(--gutter)]">
          {/* Left area */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {onBack ? <BackButton onClick={onBack} label={tr(settings.locale, 'back')} /> : null}

            {showEventSelector ? (
              <button
                type="button"
                onClick={() => setSelectorOpen(true)}
                aria-label={`Active event: ${activeEvent.title}. Switch event.`}
                className="flex items-center gap-2.5 min-h-[44px] min-w-0 pe-2 rounded-2xl cursor-pointer text-start group"
              >
                <span
                  className="w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0 text-white"
                  style={{
                    background: 'var(--brand-gradient)',
                    boxShadow: '0 4px 12px var(--primary-glow)',
                  }}
                >
                  <Sparkles className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p
                    className="text-[10.5px] font-bold uppercase tracking-[0.12em] leading-none"
                    style={{ color: 'var(--primary-ink)' }}
                  >
                    OptiCrowd
                  </p>
                  <div className="flex items-center gap-1 mt-0.5">
                    <span
                      className="font-display text-[16px] font-bold truncate"
                      style={{ color: 'var(--text)' }}
                    >
                      {activeEvent.title}
                    </span>
                    <ChevronDown
                      className="w-4 h-4 shrink-0 transition-transform group-hover:translate-y-0.5"
                      style={{ color: 'var(--text-secondary)' }}
                    />
                  </div>
                </div>
              </button>
            ) : title ? (
              <h1
                className="font-display text-[20px] font-bold truncate"
                style={{ color: 'var(--text)' }}
              >
                {title}
              </h1>
            ) : null}
          </div>

          {/* Right actions — sleek borderless glass buttons */}
          <div className="flex items-center gap-1.5 shrink-0">
            {rightSlot}
            <button
              type="button"
              onClick={cycleTheme}
              aria-label={
                resolvedTheme === 'day'
                  ? 'Switch to Night dark mode'
                  : 'Switch to Daylight bright mode'
              }
              title={
                resolvedTheme === 'day'
                  ? 'Daylight mode (tap for Night)'
                  : 'Night mode (tap for Daylight)'
              }
              className="w-[42px] h-[42px] rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-95"
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                color: resolvedTheme === 'day' ? 'var(--caution-ink)' : 'var(--accent-ink)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              {resolvedTheme === 'day' ? (
                <Sun className="w-[18px] h-[18px]" />
              ) : (
                <Moon className="w-[18px] h-[18px]" />
              )}
            </button>

            {!onBack && (
              <>
                <button
                  type="button"
                  onClick={() => pushOverlay({ type: 'notifications' })}
                  aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                  className="relative w-[42px] h-[42px] rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-95"
                  style={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    color: 'var(--text)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <Bell className="w-[18px] h-[18px]" />
                  {unreadCount > 0 && (
                    <span
                      className="absolute top-2.5 end-2.5 w-2 h-2 rounded-full"
                      style={{
                        background: 'var(--error)',
                        boxShadow: '0 0 0 2px var(--surface)',
                      }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => pushOverlay({ type: 'profile' })}
                  aria-label={`Profile and settings (${user.name})`}
                  className="w-[42px] h-[42px] rounded-full flex items-center justify-center cursor-pointer font-bold text-[13px] transition-all active:scale-95"
                  style={{
                    background: user.isGuest ? 'var(--cta-bg)' : 'var(--brand-gradient)',
                    color: user.isGuest ? 'var(--cta-text)' : '#FFFFFF',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  {user.isGuest ? (
                    <User className="w-[18px] h-[18px]" />
                  ) : (
                    user.name.slice(0, 1).toUpperCase()
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <ModalSheet
        open={selectorOpen}
        onClose={() => setSelectorOpen(false)}
        title="Select Event"
        subtitle="Switch between active festival hubs"
      >
        <div className="space-y-2.5 mb-4">
          {EVENTS.map((ev) => {
            const active = ev.id === activeEvent.id;
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => {
                  setActiveEventId(ev.id);
                  setSelectorOpen(false);
                }}
                className="w-full flex items-center gap-3 p-3 rounded-[18px] text-start cursor-pointer transition-colors"
                style={{
                  background: active ? 'var(--primary-soft)' : 'var(--bg)',
                  border: `1.5px solid ${active ? 'var(--primary)' : 'var(--border)'}`,
                }}
              >
                <img
                  src={ev.image}
                  alt=""
                  className="w-12 h-12 rounded-[12px] object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-[15px] font-bold truncate" style={{ color: 'var(--text)' }}>
                    {ev.title}
                  </p>
                  <p className="text-[12px] truncate" style={{ color: 'var(--text-secondary)' }}>
                    {ev.venue} · {ev.dateLabel}
                  </p>
                </div>
                {active && (
                  <span
                    className="text-[11px] font-bold px-2.5 py-1 rounded-full shrink-0 text-white"
                    style={{ background: 'var(--primary)' }}
                  >
                    Active
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            setSelectorOpen(false);
            pushOverlay({ type: 'join' });
          }}
          className="w-full min-h-[48px] rounded-[14px] text-[14px] font-semibold cursor-pointer"
          style={{
            background: 'var(--cta-bg)',
            color: 'var(--cta-text)',
          }}
        >
          + Join another event with QR or code
        </button>
      </ModalSheet>
    </>
  );
};
