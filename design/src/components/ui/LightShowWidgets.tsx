import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryCharging,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Signal,
  SignalLow,
  WifiOff,
} from 'lucide-react';
import { ConnectionHealth, PowerMode } from '../../types/app';
import { AccessibleExitButton, StatusBadge } from './Primitives';
import {
  DEMO_PHONE_SLOTS,
  NEUTRAL_HEX,
  PROTOCOL_LIMITS,
  PlaybackAuthorityGuard,
  SELECTABLE_DEMO_EFFECTS,
  buildDemoShowManifest,
  buildMarker4x4Grid,
  evaluateShowManifestAtTime,
  type EffectType,
  type ShowManifest,
} from '../../core/bridge';

/* ── ConnectionStatus ─────────────────────────────────────────────── */
export const ConnectionStatus: React.FC<{ health: ConnectionHealth; compact?: boolean }> = ({
  health,
  compact = false,
}) => {
  const map: Record<
    ConnectionHealth,
    { label: string; tone: 'success' | 'caution' | 'error' | 'info'; detail: string; Icon: React.ElementType }
  > = {
    healthy: {
      label: 'Healthy',
      tone: 'success',
      detail: 'Local demo · simulated connection',
      Icon: Signal,
    },
    weak: {
      label: 'Weak signal',
      tone: 'caution',
      detail: 'Cached playback will continue cleanly',
      Icon: SignalLow,
    },
    reconnecting: {
      label: 'Reconnecting',
      tone: 'caution',
      detail: 'Paused until the connection returns',
      Icon: Loader2,
    },
    resync: {
      label: 'Resync required',
      tone: 'error',
      detail: 'Display paused neutral until re-synchronized',
      Icon: RefreshCw,
    },
    offline: {
      label: 'Offline',
      tone: 'error',
      detail: 'No connection · safe neutral standby',
      Icon: WifiOff,
    },
  };

  const info = map[health];
  const Icon = info.Icon;

  if (compact) {
    return <StatusBadge label={info.label} tone={info.tone} dot />;
  }

  return (
    <div className="flex items-center gap-3">
      <div
        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
        style={{
          background:
            info.tone === 'success'
              ? 'var(--success-soft)'
              : info.tone === 'caution'
                ? 'var(--caution-soft)'
                : 'var(--error-soft)',
          color:
            info.tone === 'success'
              ? 'var(--success-ink)'
              : info.tone === 'caution'
                ? 'var(--caution-ink)'
                : 'var(--error-ink)',
        }}
      >
        <Icon className={`w-4 h-4 ${health === 'reconnecting' ? 'animate-spin' : ''}`} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold" style={{ color: 'var(--text)' }}>
          Connection: {info.label}
        </p>
        <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
          {info.detail}
        </p>
      </div>
    </div>
  );
};

/* ── SyncIndicator ────────────────────────────────────────────────── */
export const SyncIndicator: React.FC<{ synced: boolean; label: string }> = ({ synced, label }) => (
  <div
    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold"
    style={{
      background: synced ? 'var(--success-soft)' : 'var(--caution-soft)',
      color: synced ? 'var(--success-ink)' : 'var(--caution-ink)',
    }}
  >
    {synced ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Loader2 className="w-3.5 h-3.5 animate-spin" />}
    <span>{label}</span>
  </div>
);

/* ── ShowCountdown ────────────────────────────────────────────────── */
export const ShowCountdown: React.FC<{ seconds?: number; compact?: boolean }> = ({
  seconds = 142,
  compact = false,
}) => {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const id = window.setInterval(() => {
      setLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);
  const m = String(Math.floor(left / 60)).padStart(2, '0');
  const s = String(left % 60).padStart(2, '0');

  return (
    <div
      className={compact ? 'inline-flex items-baseline gap-1.5' : 'text-center py-2'}
      aria-live="off"
    >
      <span
        className={`font-extrabold tabular-nums tracking-tight ${
          compact ? 'text-[20px]' : 'text-[42px] leading-none'
        }`}
        style={{ color: 'var(--text)' }}
      >
        {m}:{s}
      </span>
      <span className="text-[12px] font-semibold uppercase tracking-wide ms-1" style={{ color: 'var(--text-secondary)' }}>
        until cue
      </span>
    </div>
  );
};

/* ── SpatialRegistrationCard (4x4 ArUco with mandatory white quiet zone) ── */
export const SpatialRegistrationCard: React.FC<{
  code: string;
  markerId?: number;
  block: string;
  status: 'waiting' | 'matched' | 'manual';
}> = ({ code, markerId = 10, block, status }) => {
  const inner = useMemo(() => buildMarker4x4Grid(markerId), [markerId]);

  return (
    <div
      className="rounded-[20px] p-5 flex flex-col items-center text-center"
      style={{
        background: '#FFFFFF',
        color: '#121C32',
        border: '2px solid #C9D2E3',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {/* Solid pure-white quiet zone (never dark-mode inverted) improves ArUco glare resistance */}
      <div className="p-4 bg-white border-2 border-[#121C32] rounded-[14px] mb-3">
        <svg
          width="176"
          height="176"
          viewBox="0 0 6 6"
          role="img"
          aria-label={`Temporary 4x4 visual registration marker ID ${markerId} (${code})`}
          shapeRendering="crispEdges"
        >
          <rect x="0" y="0" width="6" height="6" fill="#000000" />
          {inner.map((row, r) =>
            row.map((bit, c) =>
              bit === 0 ? (
                <rect key={`${r}-${c}`} x={c + 1} y={r + 1} width="1" height="1" fill="#FFFFFF" />
              ) : null
            )
          )}
        </svg>
      </div>
      <p className="font-mono text-[15px] font-extrabold text-[#121C32]">
        ID #{markerId} · {code}
      </p>
      <p className="text-[12px] font-semibold mt-0.5 text-[#53443F]">
        4×4 ArUco lease (preview pattern) · {block}
      </p>
      <span
        className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-bold"
        style={{
          background:
            status === 'matched'
              ? '#E3F4EE'
              : status === 'manual'
                ? '#E7EEFA'
                : '#FDF2DF',
          color:
            status === 'matched'
              ? '#0F5945'
              : status === 'manual'
                ? '#224482'
                : '#7D4800',
        }}
      >
        {status === 'matched'
          ? 'Simulated match'
          : status === 'manual'
            ? 'Manual block mapping active'
            : 'Sample pattern only'}
      </span>
    </div>
  );
};

/* ── FullscreenDisplay (Powered by OptiCrowd Core Deterministic Renderer) ─── */
export const FullscreenDisplay: React.FC<{
  eventId: string;
  connectionHealth: ConnectionHealth;
  powerMode: PowerMode;
  reducedMotion: boolean;
  onExit: () => void;
  onReconnect: () => void;
  onForceResync: () => void;
  onFinishDemo: () => void;
  onCycleConnection: () => void;
  onTogglePower: () => void;
}> = ({
  eventId,
  connectionHealth,
  powerMode,
  reducedMotion,
  onExit,
  onReconnect,
  onForceResync,
  onFinishDemo,
  onCycleConnection,
  onTogglePower,
}) => {
  const [selectedEffect, setSelectedEffect] = useState<EffectType>('WAVE');
  const [slotIndex, setSlotIndex] = useState(0);
  const [epoch, setEpoch] = useState(1);
  const [showVersion, setShowVersion] = useState(1);

  // Monotonic clock baseline so playback never jumps on wall-clock/timezone changes
  const monoOriginRef = useRef<number>(performance.now());
  const serverOriginRef = useRef<number>(Date.now());
  const guardRef = useRef<PlaybackAuthorityGuard>(new PlaybackAuthorityGuard());
  const [manifest, setManifest] = useState<ShowManifest>(() =>
    buildDemoShowManifest(eventId, 'WAVE', 1, 1, Date.now()),
  );
  const [nowMono, setNowMono] = useState<number>(() => performance.now());

  const [online, setOnline] = useState(() => navigator.onLine);
  const leaseLost = !online || (connectionHealth !== 'healthy' && connectionHealth !== 'weak');
  const lowPower = powerMode === 'low-power';
  const activeSlot = DEMO_PHONE_SLOTS[slotIndex] ?? DEMO_PHONE_SLOTS[0]!;

  // Commit demo manifest into Core's PlaybackAuthorityGuard whenever effect/epoch restarts
  useEffect(() => {
    const monoNow = performance.now();
    const estServerNow = serverOriginRef.current + (monoNow - monoOriginRef.current);
    const nextManifest = buildDemoShowManifest(eventId, selectedEffect, showVersion, epoch, estServerNow);
    const guard = guardRef.current;
    guard.clearLocalExitForRejoin();
    guard.applyCommand(
      {
        t: 'PREPARE',
        v: 1,
        e: epoch,
        s: showVersion,
        m: 1,
        u: `demo/${eventId}/${showVersion}`,
        h: 'demo',
        l: estServerNow + PROTOCOL_LIMITS.maxLeaseDurationMs,
      },
      estServerNow,
    );
    guard.applyCommand(
      {
        t: 'COMMIT',
        v: 1,
        e: epoch,
        s: showVersion,
        ts: estServerNow,
        l: estServerNow + PROTOCOL_LIMITS.maxLeaseDurationMs,
      },
      estServerNow,
    );
    setManifest(nextManifest);
    setNowMono(monoNow); // prevents 1-frame neutral #09132B flash when switching presets
  }, [eventId, selectedEffect, showVersion, epoch]);

  // Renew demo lease automatically while healthy/weak so demo never cuts off unexpectedly
  useEffect(() => {
    if (leaseLost) return;
    const renewNow = () => {
      const monoNow = performance.now();
      const estServerNow = serverOriginRef.current + (monoNow - monoOriginRef.current);
      const nextLease = estServerNow + PROTOCOL_LIMITS.maxLeaseDurationMs;
      guardRef.current.applyCommand(
        { t: 'RENEW', v: 1, e: epoch, s: showVersion, l: nextLease },
        estServerNow,
      );
      setManifest((prev) => ({ ...prev, leaseUntilMs: nextLease }));
      setNowMono(monoNow);
    };
    renewNow(); // renew immediately when recovering from offline/resync pause
    const renewId = window.setInterval(renewNow, 10_000);
    return () => window.clearInterval(renewId);
  }, [leaseLost, epoch, showVersion]);

  // Keep screen awake when supported (feature-detected, fails quietly on older/low-power browsers)
  useEffect(() => {
    if (leaseLost) return;
    let cancelled = false;
    let sentinel: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock
      ?.request('screen')
      .then((s) => {
        if (cancelled) void s.release().catch(() => {});
        else sentinel = s;
      })
      .catch(() => {
        // Ignore Wake Lock denial (e.g. iOS Low Power Mode)
      });
    return () => {
      cancelled = true;
      sentinel?.release().catch(() => {});
    };
  }, [leaseLost]);

  // Suspend rendering & require resync when tab/phone locks or switches away
  const onForceResyncRef = useRef(onForceResync);
  onForceResyncRef.current = onForceResync;
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        onForceResyncRef.current();
      }
    };
    const onOffline = () => { setOnline(false); onForceResyncRef.current(); };
    const onOnline = () => setOnline(true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    if (!navigator.onLine) onOffline();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  // Low-power static skips high-frequency animation loop; normal mode runs smooth 24fps deterministic ticks
  useEffect(() => {
    if (leaseLost || lowPower || reducedMotion) return;
    const id = window.setInterval(() => {
      setNowMono(performance.now());
    }, 42);
    return () => window.clearInterval(id);
  }, [leaseLost, lowPower, reducedMotion]);

  const estimatedServerNow = serverOriginRef.current + (nowMono - monoOriginRef.current);
  const leaseActive = guardRef.current.isLeaseActive(estimatedServerNow);

  const frame = evaluateShowManifestAtTime(
    manifest,
    activeSlot.u,
    activeSlot.v,
    estimatedServerNow,
    {
      participantId: activeSlot.id,
      reducedMotion,
    },
  );

  const ended = frame.reason === 'SHOW_ENDED';
  useEffect(() => {
    if (ended && !leaseLost) onFinishDemo();
  }, [ended, leaseLost, onFinishDemo]);
  const showNeutral = leaseLost || !leaseActive || ended;
  const bgStyle: React.CSSProperties = showNeutral
    ? { background: NEUTRAL_HEX }
    : lowPower
      ? { background: '#1A1118' }
      : {
          background: frame.hex,
          transition: reducedMotion ? 'none' : 'background 90ms linear',
        };

  const handleSelectEffect = (next: EffectType) => {
    const nextEpoch = epoch + 1;
    setShowVersion((v) => v + 1);
    setEpoch(nextEpoch);
    setSelectedEffect(next);
  };

  const handleSafeExit = () => {
    guardRef.current.triggerLocalExit();
    onExit();
  };

  const handleReconnect = () => {
    setEpoch((e) => e + 1);
    setShowVersion((v) => v + 1);
    onReconnect();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between p-5 select-none"
      style={{
        ...bgStyle,
        color: '#F4F7FF',
        paddingTop: 'calc(20px + var(--safe-top))',
        paddingBottom: 'calc(20px + var(--safe-bottom))',
      }}
      role="application"
      aria-label="Active light show display"
    >
      {/* Top minimal chrome — always accessible exit */}
      <div className="flex items-center justify-between gap-2">
        <div
          className="px-3 py-1.5 rounded-full text-[12px] font-bold flex items-center gap-1.5"
          style={{
            background: 'rgba(9, 19, 43, 0.72)',
            border: '1px solid rgba(255,255,255,0.28)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <span
            className="w-2 h-2 rounded-full"
            style={{
              background:
                connectionHealth === 'healthy' && !showNeutral
                  ? '#3BD1A6'
                  : showNeutral
                    ? '#FF6B77'
                    : '#F5B44B',
            }}
          />
          <span>
            {showNeutral
              ? 'Sync paused'
              : connectionHealth === 'weak'
                ? 'Cached · Weak'
                : lowPower
                  ? 'Low-power static'
                  : `Demo · ${activeSlot.label}`}
          </span>
        </div>

        <AccessibleExitButton onClick={handleSafeExit} label="Exit Show" />
      </div>

      {/* Center subtle status ONLY when lease lost or low power */}
      <div className="flex flex-col items-center justify-center text-center px-4 my-auto">
        {showNeutral ? (
          <div
            className="max-w-[300px] p-5 rounded-[20px] space-y-3"
            style={{
              background: 'rgba(18, 28, 50, 0.92)',
              border: '1px solid rgba(255,255,255,0.2)',
            }}
          >
            <WifiOff className="w-8 h-8 mx-auto text-[#FF6B77]" />
            <h2 className="text-[18px] font-bold">Safe Neutral Standby</h2>
            <p className="text-[13px] text-white/80 leading-relaxed">
              Sync or authorization lease was lost (or app went to background), so your screen
              shifted to neutral {NEUTRAL_HEX}. Reconnect to rejoin safely.
            </p>
            <button
              type="button"
              onClick={handleReconnect}
              className="w-full min-h-[48px] rounded-[12px] bg-white text-[#121C32] font-bold text-[14px] cursor-pointer"
            >
              Restart local demo
            </button>
          </div>
        ) : lowPower ? (
          <div className="space-y-2 opacity-85">
            <BatteryCharging className="w-8 h-8 mx-auto text-[#FBBF49]" />
            <p className="text-[14px] font-semibold">Low-Power Static Cue</p>
            <p className="text-[12px] text-white/75 max-w-[240px]">
              Sensors &amp; camera paused. Dimmed calm hue active to preserve battery.
            </p>
          </div>
        ) : (
          <div
            className="px-3.5 py-2 rounded-2xl space-y-0.5"
            style={{ background: 'rgba(9,19,43,0.42)', backdropFilter: 'blur(6px)' }}
          >
            <p className="text-[12px] uppercase tracking-[0.2em] font-semibold">
              {selectedEffect} · {frame.hex}
            </p>
            <p className="text-[11px] text-white/80">
              Core math @ u={activeSlot.u.toFixed(2)}, v={activeSlot.v.toFixed(2)} · epoch {epoch}
            </p>
          </div>
        )}
      </div>

      {/* Bottom subtle Core demo controls — switch preset, phone pixel slot (P1..P4), signal, power */}
      <div className="space-y-2">
        {!showNeutral && !lowPower && (
          <div className="flex items-center justify-start gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {SELECTABLE_DEMO_EFFECTS.map((ef) => (
              <button
                key={ef.id}
                type="button"
                onClick={() => handleSelectEffect(ef.id)}
                className="shrink-0 min-h-[44px] px-2.5 rounded-full text-[11px] font-semibold cursor-pointer"
                style={{
                  background: selectedEffect === ef.id ? '#FFFFFF' : 'rgba(9,19,43,0.62)',
                  color: selectedEffect === ef.id ? '#100B11' : '#FFFFFF',
                  border: '1px solid rgba(255,255,255,0.28)',
                }}
              >
                {ef.label}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setSlotIndex((i) => (i + 1) % DEMO_PHONE_SLOTS.length)}
            className="min-h-[38px] px-3 rounded-full text-[11px] font-semibold cursor-pointer"
            style={{
              background: 'rgba(9,19,43,0.68)',
              border: '1px solid rgba(255,255,255,0.28)',
            }}
          >
            Pixel: {activeSlot.label}
          </button>
          <button
            type="button"
            onClick={onCycleConnection}
            className="min-h-[38px] px-3 rounded-full text-[11px] font-semibold cursor-pointer"
            style={{
              background: 'rgba(9,19,43,0.68)',
              border: '1px solid rgba(255,255,255,0.28)',
            }}
          >
            Signal: {connectionHealth}
          </button>
          <button
            type="button"
            onClick={onTogglePower}
            className="min-h-[38px] px-3 rounded-full text-[11px] font-semibold cursor-pointer"
            style={{
              background: 'rgba(9,19,43,0.68)',
              border: '1px solid rgba(255,255,255,0.28)',
            }}
          >
            {lowPower ? 'Normal power' : 'Low-power'}
          </button>
          <button
            type="button"
            onClick={onFinishDemo}
            className="min-h-[38px] px-3 rounded-full text-[11px] font-semibold cursor-pointer"
            style={{
              background: 'rgba(255,255,255,0.2)',
              border: '1px solid rgba(255,255,255,0.36)',
            }}
          >
            End demo
          </button>
        </div>
      </div>
    </div>
  );
};
