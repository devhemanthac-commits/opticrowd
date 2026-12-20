import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  Camera,
  CheckCircle2,
  Compass,
  Coffee,
  Home,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppBar } from '../components/ui/AppBar';
import {
  Banner,
  Button,
  PermissionSheet,
  StatusBadge,
} from '../components/ui/Primitives';
import {
  ConnectionStatus,
  FullscreenDisplay,
  SpatialRegistrationCard,
  SyncIndicator,
} from '../components/ui/LightShowWidgets';
import { ConnectionHealth, LightShowStage } from '../types/app';
import { leaseDemoMarkerId } from '../core/bridge';

const HEALTH_CYCLE: ConnectionHealth[] = ['healthy', 'weak', 'reconnecting', 'resync', 'offline'];

export const LightShowScreen: React.FC = () => {
  const {
    activeEvent,
    showStage,
    setShowStage,
    arucoCode,
    assignedBlock,
    setAssignedBlock,
    connectionHealth,
    setConnectionHealth,
    powerMode,
    setPowerMode,
    settings,
    updateSettings,
    setActiveTab,
    showFeedback,
    setShowFeedback,
    toast,
  } = useApp();

  const [permOpen, setPermOpen] = useState(false);
  const [regStatus, setRegStatus] = useState<'waiting' | 'matched' | 'manual'>('waiting');
  const [calState, setCalState] = useState<'ready' | 'recalibrating' | 'unsupported'>('ready');
  const leasedMarkerId = useMemo(() => leaseDemoMarkerId(activeEvent.id), [activeEvent.id]);

  const cycleConnection = () => {
    const idx = HEALTH_CYCLE.indexOf(connectionHealth);
    const next = HEALTH_CYCLE[(idx + 1) % HEALTH_CYCLE.length];
    setConnectionHealth(next);
  };

  const toggleLowPower = () => {
    setPowerMode(powerMode === 'low-power' ? 'normal' : 'low-power');
  };

  // Fullscreen immersive Active Display — no bottom nav, no ads
  if (showStage === 'active') {
    return (
      <FullscreenDisplay
        eventId={activeEvent.id}
        connectionHealth={connectionHealth}
        powerMode={powerMode}
        reducedMotion={settings.reducedMotion}
        onExit={() => {
          setShowStage('ready');
          toast('Exited active display safely', 'default');
        }}
        onReconnect={() => {
          if (!navigator.onLine || document.hidden) return;
          setConnectionHealth('healthy');
        }}
        onForceResync={() => setConnectionHealth('resync')}
        onFinishDemo={() => setShowStage('complete')}
        onCycleConnection={cycleConnection}
        onTogglePower={toggleLowPower}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar
        title="Light Show"
        onBack={
          showStage === 'lobby'
            ? undefined
            : () => {
                const prev: Partial<Record<LightShowStage, LightShowStage>> = {
                  register: 'lobby',
                  calibrate: 'register',
                  ready: 'calibrate',
                  complete: 'lobby',
                };
                setShowStage(prev[showStage] ?? 'lobby');
              }
        }
      />

      <main className="flex-1 overflow-y-auto oc-scroll px-[var(--gutter)] py-4 md:py-6 pb-8 oc-animate-in">
        <div className="oc-container-form space-y-4">
        {/* Progress indicator for core journey */}
        {showStage !== 'complete' && (
          <div className="flex items-center gap-1.5" aria-label={`Step: ${showStage}`}>
            {(['lobby', 'register', 'calibrate', 'ready'] as const).map((s, idx) => {
              const order = ['lobby', 'register', 'calibrate', 'ready'];
              const cur = order.indexOf(showStage);
              return (
                <div
                  key={s}
                  className="h-1.5 flex-1 rounded-full transition-colors"
                  style={{
                    background: idx <= cur ? 'var(--primary)' : 'var(--surface-muted)',
                  }}
                />
              );
            })}
          </div>
        )}

        {/* ── STAGE 1: SHOW LOBBY (Asymmetric Bento) ───────────── */}
        {showStage === 'lobby' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div
              className="sm:col-span-2 rounded-[26px] p-6 text-white relative overflow-hidden"
              style={{
                background: 'linear-gradient(145deg, #100B11 0%, #4E1F2A 54%, #B54D1F 100%)',
                border: '1px solid rgba(255,236,224,0.14)',
              }}
            >
              <div
                className="absolute -top-12 -end-10 w-44 h-44 rounded-full blur-3xl opacity-50 pointer-events-none"
                style={{ background: 'var(--brand-gradient)' }}
              />
              <div className="relative z-10">
              <div className="flex items-center justify-between gap-2 mb-3">
                <StatusBadge label="Guest friendly · No sign-up" tone="primary" />
                <span className="text-[12px] font-semibold text-white/80">
                  {activeEvent.nextShowTime}
                </span>
              </div>
              <h2 className="font-display text-[26px] font-bold leading-tight">
                {activeEvent.nextShowTitle}
              </h2>
              <p className="text-[13px] text-white/80 mt-1">{activeEvent.stage}</p>
              <div
                className="mt-5 pt-3.5 flex items-center justify-between"
                style={{ borderTop: '1px solid rgba(255,255,255,0.18)' }}
              >
                <span className="text-[12px] uppercase tracking-[0.1em] text-white/75">
                  Show time
                </span>
                <span className="font-display text-[24px] font-bold tabular-nums text-[#FFD480]">{activeEvent.nextShowTime}</span>
              </div>
              </div>
            </div>

            <div className="oc-bento-tile p-4">
              <ConnectionStatus health={connectionHealth} />
            </div>

            <div className="oc-bento-tint-amber p-4 flex flex-col justify-between gap-2">
              <span className="oc-eyebrow" style={{ color: 'var(--accent-ink)' }}>
                Device mode
              </span>
              <p className="font-display text-[17px] font-bold" style={{ color: 'var(--text)' }}>
                {powerMode === 'low-power' ? 'Low-power static' : 'Local demo'}
              </p>
              <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                No per-frame streaming
              </p>
            </div>

            <section className="sm:col-span-2 oc-bento-muted p-5 space-y-2.5">
              <h3 className="text-[15px] font-bold flex items-center gap-2" style={{ color: 'var(--text)' }}>
                <ShieldCheck className="w-4 h-4" style={{ color: 'var(--success-ink)' }} />
                Safety &amp; comfort notes
              </h3>
              <ul className="text-[13px] space-y-1.5 leading-snug list-disc ps-5" style={{ color: 'var(--text-secondary)' }}>
                <li>Smooth, calm color transitions — no forced strobe flashes.</li>
                <li>An accessible Exit Show button stays visible at all times.</li>
                <li>No ads or pop-ups appear during active light show playback.</li>
                <li>For emergencies, follow staff directions or call local services.</li>
              </ul>
            </section>

            {/* Primary thumb-zone action */}
            <div className="sm:col-span-2 space-y-2.5 pt-1">
              <Button
                fullWidth
                icon={<Sparkles className="w-4 h-4" />}
                onClick={() => {
                  const u = new URL(window.location.href);
                  u.searchParams.set('mode', 'live');
                  window.location.assign(u.toString());
                }}
              >
                Join Live 4-Phone Show
              </Button>
              <Button
                fullWidth
                variant="secondary"
                onClick={() => setPermOpen(true)}
              >
                Try Local Demo Preview
              </Button>
              <Button
                fullWidth
                variant="outline"
                onClick={() => {
                  setRegStatus('manual');
                  setShowStage('register');
                }}
              >
                Use manual block fallback
              </Button>
            </div>
          </div>
        )}

        {/* ── STAGE 2: SPATIAL REGISTRATION (ArUco) ────────────── */}
        {showStage === 'register' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-[22px] font-extrabold leading-tight" style={{ color: 'var(--text)' }}>
                Spatial Registration
              </h2>
              <p className="text-[13px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                Try a simulated match or choose your block manually. This preview cannot be scanned.
              </p>
            </div>

            <SpatialRegistrationCard
              code={arucoCode}
              markerId={leasedMarkerId}
              block={assignedBlock}
              status={regStatus}
            />

            {regStatus === 'manual' && (
              <div
                className="py-3 space-y-2"
                style={{ borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}
              >
                <label htmlFor="block-select" className="text-[13px] font-bold block">
                  Select your viewing block manually
                </label>
                <select
                  id="block-select"
                  value={assignedBlock}
                  onChange={(e) => setAssignedBlock(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-[12px] text-[14px] font-semibold"
                  style={{
                    background: 'var(--bg)',
                    border: '1.5px solid var(--border-strong)',
                    color: 'var(--text)',
                  }}
                >
                  <option>Block A · Front Bowl</option>
                  <option>Block B · North Bowl</option>
                  <option>Block C · Heated Terrace</option>
                  <option>Block D · East Accessible Deck</option>
                </select>
              </div>
            )}

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="md"
                className="flex-1"
                icon={<RefreshCw className="w-4 h-4" />}
                onClick={() => {
                  setRegStatus('matched');
                  toast('Demo marker matched to Block B', 'success');
                }}
              >
                Simulate Match
              </Button>
              <Button
                variant="outline"
                size="md"
                className="flex-1"
                onClick={() => setRegStatus((s) => (s === 'manual' ? 'waiting' : 'manual'))}
              >
                {regStatus === 'manual' ? 'Show Marker' : 'Manual Map'}
              </Button>
            </div>

            <Button fullWidth onClick={() => setShowStage('calibrate')}>
              Continue to Calibration
            </Button>
          </div>
        )}

        {/* ── STAGE 3: CALIBRATION (NO raw GPS/XYZ/hardware IDs) ── */}
        {showStage === 'calibrate' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-[22px] font-extrabold leading-tight" style={{ color: 'var(--text)' }}>
                Quick Calibration
              </h2>
              <p className="text-[13px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                We only track high-level readiness — no raw GPS coordinates, XYZ vectors, or
                sensitive device IDs are shown or stored.
              </p>
            </div>

            <div
              className="py-6 flex flex-col items-center text-center space-y-3"
              style={{ borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}
            >
              <div
                className="w-16 h-16 rounded-full flex items-center justify-center"
                style={{
                  background:
                    calState === 'ready'
                      ? 'var(--success-soft)'
                      : calState === 'recalibrating'
                        ? 'var(--caution-soft)'
                        : 'var(--info-soft)',
                  color:
                    calState === 'ready'
                      ? 'var(--success-ink)'
                      : calState === 'recalibrating'
                        ? 'var(--caution-ink)'
                        : 'var(--info-ink)',
                }}
              >
                {calState === 'ready' ? (
                  <CheckCircle2 className="w-8 h-8" />
                ) : calState === 'recalibrating' ? (
                  <RefreshCw className="w-8 h-8 animate-spin" />
                ) : (
                  <Compass className="w-8 h-8" />
                )}
              </div>

              <StatusBadge
                label={
                  calState === 'ready'
                    ? 'Demo Ready'
                    : calState === 'recalibrating'
                      ? 'Recalibrating…'
                      : 'Positioning Unavailable — Static Mode'
                }
                tone={
                  calState === 'ready'
                    ? 'success'
                    : calState === 'recalibrating'
                      ? 'caution'
                      : 'info'
                }
                dot
              />

              <p className="text-[13px] max-w-[260px]" style={{ color: 'var(--text-secondary)' }}>
                {calState === 'ready'
                  ? 'Your device is aligned with Block B and ready for synchronized cues.'
                  : calState === 'recalibrating'
                    ? 'Hold your phone upright facing the stage for 2 seconds.'
                    : 'Unsupported browser or motion denied. Static organizer-assisted mapping is active.'}
              </p>

              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {(['ready', 'recalibrating', 'unsupported'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setCalState(st);
                      setPowerMode(st === 'unsupported' ? 'positioning-unavailable' : 'normal');
                    }}
                    className="px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer capitalize"
                    style={{
                      background: calState === st ? 'var(--primary-soft)' : 'var(--surface-muted)',
                      color: calState === st ? 'var(--primary-ink)' : 'var(--text-secondary)',
                    }}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <Banner
              tone="info"
              compact
              message="Browser fallback uses static or organizer-assisted mapping. Optional native ARCore/ARKit tracking is only used on supported phones."
            />

            <Button fullWidth onClick={() => setShowStage('ready')}>
              Enter Ready Room
            </Button>
          </div>
        )}

        {/* ── STAGE 4: READY ROOM ──────────────────────────────── */}
        {showStage === 'ready' && (
          <div className="space-y-4">
            <div
              className="py-6 text-center space-y-2"
              style={{ borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}
            >
              <SyncIndicator
                synced={connectionHealth === 'healthy' || connectionHealth === 'weak'}
                label={
                  connectionHealth === 'healthy'
                    ? 'Local demo ready'
                    : connectionHealth === 'weak'
                      ? 'Cached ready (weak signal)'
                      : 'Needs resync before cue'
                }
              />
              <p className="py-2 font-display text-[36px] font-bold tabular-nums">{activeEvent.nextShowTime}</p>
              <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                Mapped zone: <strong>{assignedBlock}</strong>
              </p>
            </div>

            <ConnectionStatus health={connectionHealth} />

            {/* Power / Compatibility Mode */}
            <div
              className="py-4 space-y-3"
              style={{ borderBottom: '1px solid var(--border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-bold flex items-center gap-2">
                  <BatteryCharging className="w-4 h-4" style={{ color: 'var(--primary-ink)' }} />
                  Power &amp; compatibility
                </span>
                <StatusBadge
                  label={
                    powerMode === 'normal'
                      ? 'Normal'
                      : powerMode === 'low-power'
                        ? 'Low-power static'
                        : 'Static fallback'
                  }
                  tone={powerMode === 'normal' ? 'success' : 'caution'}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={toggleLowPower}
                  className="min-h-[44px] px-3 rounded-[12px] text-[13px] font-semibold cursor-pointer"
                  style={{
                    background:
                      powerMode === 'low-power' ? 'var(--primary-soft)' : 'var(--surface-muted)',
                    color: powerMode === 'low-power' ? 'var(--primary-ink)' : 'var(--text)',
                  }}
                >
                  {powerMode === 'low-power' ? 'Use Normal Mode' : 'Low-Power Static'}
                </button>
                <button
                  type="button"
                  onClick={cycleConnection}
                  className="min-h-[44px] px-3 rounded-[12px] text-[13px] font-semibold cursor-pointer flex items-center justify-center gap-1.5"
                  style={{ background: 'var(--surface-muted)', color: 'var(--text)' }}
                >
                  <WifiOff className="w-3.5 h-3.5" />
                  Test Signal
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <Button
                fullWidth
                icon={<Sparkles className="w-4 h-4" />}
                onClick={() => setShowStage('active')}
              >
                Launch Active Display (Demo)
              </Button>
              <Button fullWidth variant="outline" onClick={() => setShowStage('lobby')}>
                Leave Show
              </Button>
            </div>
          </div>
        )}

        {/* ── STAGE 5: COMPLETION ──────────────────────────────── */}
        {showStage === 'complete' && (
          <div className="space-y-4 pt-2">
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
              <h2 className="text-[22px] font-extrabold">Thank you for lighting the sky</h2>
              <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                The Aurora Wave session has ended. Head out via the illuminated East Terrace markers
                or grab a warm drink before the finale.
              </p>

              <div className="pt-2 space-y-2">
                <p className="text-[12px] font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                  Optional feedback
                </p>
                <div className="flex items-center justify-center gap-2">
                  {['Great', 'Okay', 'Sync issue'].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setShowFeedback(opt);
                        toast(`Feedback recorded: ${opt} (demo)`, 'success');
                      }}
                      className="min-h-[44px] px-4 rounded-full text-[13px] font-semibold cursor-pointer"
                      style={{
                        background:
                          showFeedback === opt ? 'var(--primary)' : 'var(--surface-muted)',
                        color: showFeedback === opt ? 'var(--text-inverse)' : 'var(--text)',
                      }}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <Button
                fullWidth
                icon={<Home className="w-4 h-4" />}
                onClick={() => {
                  setShowStage('lobby');
                  setActiveTab('home');
                }}
              >
                Return Home
              </Button>
              <Button
                fullWidth
                variant="secondary"
                icon={<Coffee className="w-4 h-4" />}
                onClick={() => {
                  setShowStage('lobby');
                  setActiveTab('shop');
                }}
              >
                Browse Snacks &amp; Hot Drinks
              </Button>
            </div>
          </div>
        )}
        </div>
      </main>

      {/* Permission sheet — requested ONLY when user taps Join Show */}
      <PermissionSheet
        open={permOpen}
        onClose={() => setPermOpen(false)}
        title="Allow motion & camera?"
        explanation="Used briefly during setup to verify your viewing orientation. Camera stays off during active playback, and you can skip permissions using manual block mapping."
        icon={<Camera className="w-5 h-5" />}
        allowLabel="Allow & Continue"
        fallbackLabel="Skip — use manual block mapping"
        onAllow={() => {
          updateSettings({ cameraPermission: 'granted', motionPermission: 'granted' });
          setPermOpen(false);
          setRegStatus('waiting');
          setShowStage('register');
        }}
        onFallback={() => {
          updateSettings({ cameraPermission: 'denied', motionPermission: 'denied' });
          setPermOpen(false);
          setRegStatus('manual');
          setShowStage('register');
          toast('Using manual block fallback — no sensors required', 'default');
        }}
      />
    </div>
  );
};
