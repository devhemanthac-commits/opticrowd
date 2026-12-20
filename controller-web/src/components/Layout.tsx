import React, { useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Moon, QrCode, Sparkles, Square, Sun, X } from 'lucide-react';
import { useController, type ControllerView } from '../context/ControllerContext';

const TABS: readonly { readonly id: ControllerView; readonly label: string }[] = [
  { id: 'stage', label: 'Stage' },
  { id: 'crowd', label: 'Crowd' },
  { id: 'looks', label: 'Looks' },
  { id: 'event', label: 'Event' },
];

export const Layout: React.FC<{ children: React.ReactNode; onSwitchToLive?: () => void }> = ({
  children,
  onSwitchToLive,
}) => {
  const {
    theme,
    toggleTheme,
    activeView,
    setActiveView,
    event,
    liveManifest,
    estimatedServerNowMs,
    emergencyStop,
    qrModalOpen,
    setQrModalOpen,
    toastMsg,
  } = useController();

  const isLive =
    liveManifest?.status === 'COMMITTED' &&
    estimatedServerNowMs <= liveManifest.leaseUntilMs &&
    estimatedServerNowMs < liveManifest.startAtMs + liveManifest.durationMs;

  const isCountingDown = isLive && estimatedServerNowMs < liveManifest.startAtMs;
  const qrPayload = JSON.stringify({
    app: 'opticrowd',
    eventId: event?.eventId ?? 'evt_winter_hacks_2027',
    code: event?.joinCode ?? '2027',
  });

  useEffect(() => {
    if (!qrModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQrModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [qrModalOpen, setQrModalOpen]);

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
      {/* Clean Single-Row Studio Header */}
      <header
        className="h-16 px-3 sm:px-5 lg:px-8 flex items-center justify-between gap-2 lg:gap-4 sticky top-0 z-30"
        style={{
          background: 'color-mix(in srgb, var(--bg) 82%, transparent)',
          borderBottom: '1px solid var(--border)',
          backdropFilter: 'blur(20px)',
        }}
      >
        {/* Brand */}
        <button
          type="button"
          onClick={() => setActiveView('stage')}
          className="flex items-center gap-2.5 cursor-pointer shrink-0"
        >
          <span
            className="w-8 h-8 rounded-[10px] flex items-center justify-center text-white"
            style={{ background: 'var(--brand-gradient)' }}
          >
            <Sparkles className="w-4 h-4" />
          </span>
          <span className="font-display max-[359px]:sr-only text-[17px] font-bold tracking-tight">OptiCrowd</span>
        </button>

        {/* 4 Simple Centered Tabs */}
        <nav
          aria-label="Primary"
          className="hidden lg:flex items-center gap-1 p-1 rounded-full"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
        >
          {TABS.map(({ id, label }) => {
            const active = activeView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                className="px-4 py-1.5 rounded-full text-[13px] font-semibold cursor-pointer transition-all"
                style={{
                  background: active ? 'var(--cta-bg)' : 'transparent',
                  color: active ? 'var(--cta-text)' : 'var(--text-secondary)',
                }}
              >
                {label}
              </button>
            );
          })}
        </nav>

        {/* Right Actions: QR, Theme, Stop */}
        <div className="flex items-center gap-2 shrink-0">
          {isLive && (
            <span
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold"
              style={{
                background: isCountingDown ? 'var(--accent-soft)' : 'var(--primary-soft)',
                color: isCountingDown ? 'var(--accent-ink)' : 'var(--primary-ink)',
              }}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{ background: isCountingDown ? 'var(--accent)' : 'var(--primary)' }}
              />
              {isCountingDown
                ? `Starting in ${Math.max(1, Math.ceil((liveManifest.startAtMs - estimatedServerNowMs) / 1000))}s`
                : 'Demo'}
            </span>
          )}

          {onSwitchToLive && (
            <button
              type="button"
              onClick={onSwitchToLive}
              className="h-9 px-3.5 rounded-full text-[12px] font-bold flex items-center gap-1.5 cursor-pointer"
              style={{
                background: 'var(--primary-soft)',
                color: 'var(--primary-ink)',
                border: '1px solid var(--primary)',
              }}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--primary)' }} />
              Live
            </button>
          )}

          <button
            type="button"
            onClick={() => setQrModalOpen(true)}
            className="h-9 px-3.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Demo QR</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }}
          >
            {theme === 'night' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {isLive ? (
            <button
              type="button"
              onClick={() => emergencyStop()}
              className="h-9 px-4 rounded-full text-[13px] font-bold text-white flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
              style={{ background: 'var(--error-solid)' }}
            >
              <Square className="w-3 h-3 fill-current" />
              Stop
            </button>
          ) : (
            <span
              className="h-9 px-3.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5"
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
              }}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--text-muted)' }} />
              {liveManifest?.status === 'STOPPED' ? 'Stopped' : 'Standby'}
            </span>
          )}
        </div>
      </header>

      {/* Mobile Tab Row */}
      <div className="flex lg:hidden gap-1.5 px-4 pt-3">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveView(id)}
            className="flex-1 py-2 rounded-full text-[13px] font-semibold cursor-pointer"
            style={{
              background: activeView === id ? 'var(--cta-bg)' : 'var(--surface)',
              color: activeView === id ? 'var(--cta-text)' : 'var(--text-secondary)',
              border: '1px solid var(--border)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Spacious Centered Canvas */}
      <main className="flex-1 w-full max-w-[1160px] mx-auto px-5 lg:px-8 py-6 lg:py-8">
        {children}
      </main>

      {/* Clean Projector Join QR Modal */}
      {qrModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-5"
          style={{ background: 'rgba(8, 5, 10, 0.78)', backdropFilter: 'blur(12px)' }}
          onClick={() => setQrModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="qr-modal-title"
            className="relative w-full max-w-[380px] rounded-[28px] p-8 flex flex-col items-center text-center gap-4 shadow-2xl"
            style={{ background: 'var(--surface)', border: '1px solid var(--border-strong)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setQrModalOpen(false)}
              aria-label="Close"
              autoFocus
              className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
              style={{ background: 'var(--surface-muted)', color: 'var(--text-secondary)' }}
            >
              <X className="w-4 h-4" />
            </button>
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em]" style={{ color: 'var(--primary-ink)' }}>
              QR preview
            </p>
            <h2 id="qr-modal-title" className="font-display text-[22px] font-bold">{event?.name ?? 'OptiCrowd Show'}</h2>
            <div className="p-4 rounded-2xl bg-white">
              <QRCodeSVG value={qrPayload} size={200} level="M" />
            </div>
            <div>
              <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Demo code · switch to Live for real 4-phone sync</p>
              <p className="font-display text-[32px] font-bold tracking-[0.18em] leading-tight mt-0.5">
                {event?.joinCode ?? '2027'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Toast (top-right so it never covers stage countdown or Quick Looks) */}
      {toastMsg && (
        <div className="fixed top-32 lg:top-20 right-4 max-w-[calc(100%-2rem)] z-50 pointer-events-none">
          <div
            className="px-5 py-2.5 rounded-full text-[13px] font-semibold shadow-2xl"
            style={{
              background:
                toastMsg.tone === 'error'
                  ? 'var(--error-solid)'
                  : toastMsg.tone === 'success'
                    ? '#0F5C47'
                    : toastMsg.tone === 'caution'
                      ? '#8F5304'
                      : 'var(--surface-elevated)',
              color: '#FFFFFF',
            }}
          >
            {toastMsg.text}
          </div>
        </div>
      )}
    </div>
  );
};
