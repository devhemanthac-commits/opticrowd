import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Play, QrCode, Sparkles, Square, Users } from 'lucide-react';
import {
  deterministicHash01,
  evaluateShowManifestAtTime,
  type EffectType,
} from '../../../Core/src/index.ts';
import { useController } from '../context/ControllerContext';

const QUICK_MOODS: readonly {
  readonly effect: EffectType;
  readonly label: string;
  readonly sub: string;
  readonly gradient: string;
  readonly palette: readonly string[];
  readonly speedHz?: number;
}[] = [
  {
    effect: 'WAVE',
    label: 'Sunset Wave',
    sub: 'Warm sweeping coral',
    gradient: 'linear-gradient(135deg, #2A1216 0%, #D93B25 55%, #FBBF49 100%)',
    palette: ['#1A1014', '#D93B25', '#FF6B52', '#FBBF49'],
    speedHz: 0.45,
  },
  {
    effect: 'RIPPLE',
    label: 'Stage Ripple',
    sub: 'Radiating from center',
    gradient: 'radial-gradient(circle, #FBBF49 0%, #FF6B52 45%, #1D0F1B 100%)',
    palette: ['#100B11', '#FF6B52', '#FBBF49'],
    speedHz: 0.5,
  },
  {
    effect: 'SNOWFALL',
    label: 'Night Snow',
    sub: 'Calm winter drift',
    gradient: 'linear-gradient(180deg, #09132B 0%, #1F325C 70%, #DCE6F7 100%)',
    palette: ['#09132B', '#FFFFFF'],
    speedHz: 0.35,
  },
  {
    effect: 'RAINBOW',
    label: 'Soft Rainbow',
    sub: 'Slow full-spectrum',
    gradient: 'linear-gradient(135deg, #FF6B52 0%, #FBBF49 35%, #3CDCA8 70%, #5E5CE6 100%)',
    palette: ['#FF6B52', '#FBBF49', '#3CDCA8', '#5E5CE6'],
    speedHz: 0.4,
  },
  {
    effect: 'GENTLE_DISCO',
    label: 'Warm Pulse',
    sub: 'Smooth festival glow',
    gradient: 'linear-gradient(135deg, #521845 0%, #E0432D 55%, #FFD480 100%)',
    palette: ['#3B1233', '#FF6B52', '#FBBF49'],
    speedHz: 0.6,
  },
  {
    effect: 'TEXT_SCROLL',
    label: '2027 Finale',
    sub: 'High-density preview only',
    gradient: 'linear-gradient(135deg, #0C1020 0%, #3E2235 60%, #FBBF49 100%)',
    palette: ['#09132B', '#FBBF49'],
    speedHz: 0.5,
  },
];

type StagePreviewStyle = 'crowd' | 'arena' | 'smooth';

interface LightPoint {
  readonly u: number;
  readonly v: number;
  readonly size: number;
}

function generateCrowdPoints(cols: number, rows: number, seed: number): LightPoint[] {
  const pts: LightPoint[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const jx = (deterministicHash01(c, r, seed) - 0.5) * (0.65 / cols);
      const jy = (deterministicHash01(c, r, seed + 91) - 0.5) * (0.6 / rows);
      const u = Math.max(0.02, Math.min(0.98, (c + 0.5) / cols + jx));
      const v = Math.max(0.08, Math.min(0.95, 0.08 + ((r + 0.5) / rows) * 0.84 + jy));
      // Subtle depth scale: lights in front (higher v) slightly larger than back rows
      const size = 0.72 + v * 0.62;
      pts.push({ u, v, size });
    }
  }
  return pts;
}

export const StageView: React.FC = () => {
  const {
    event,
    participants,
    phoneRuntimes,
    draftTitle,
    previewManifest,
    liveManifest,
    previewOverride,
    estimatedServerNowMs,
    preSampledImageColors,
    selectQuickLook,
    goLiveNow,
    emergencyStop,
    setQrModalOpen,
    setActiveView,
  } = useController();

  const [viewStyle, setViewStyle] = useState<StagePreviewStyle>('arena');
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const onlineCount = phoneRuntimes.filter((r) => !r.offline).length;
  const isLive =
    liveManifest?.status === 'COMMITTED' &&
    estimatedServerNowMs <= liveManifest.leaseUntilMs &&
    estimatedServerNowMs < liveManifest.startAtMs + liveManifest.durationMs;

  const isArmedCountdown = isLive && !previewOverride && liveManifest !== null && estimatedServerNowMs < liveManifest.startAtMs;
  const activeManifest = isLive && liveManifest && !previewOverride ? liveManifest : previewManifest;

  const crowdDots = useMemo(() => {
    if (viewStyle === 'crowd') return generateCrowdPoints(18, 9, 41); // ~162 lights
    if (viewStyle === 'arena') return generateCrowdPoints(32, 15, 77); // ~480 lights
    return [];
  }, [viewStyle]);

  // Pure glowing concert visualization (no cartoon phone rectangles!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Rich dark concert hall base
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#070912');
    bgGrad.addColorStop(1, '#091022');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    if (viewStyle === 'smooth') {
      // Continuous seamless look preview (exact Core math across entire stage)
      const cols = 48;
      const rows = 26;
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const u = (c + 0.5) / cols;
          const v = (r + 0.5) / rows;
          const res = evaluateShowManifestAtTime(activeManifest, u, v, estimatedServerNowMs, {
            preSampledImageColors,
          });
          ctx.fillStyle = res.hex;
          ctx.fillRect(c * cw - 0.5, r * ch - 0.5, cw + 1, ch + 1);
        }
      }
      // Subtle vignette so edges melt smoothly
      const vig = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, w * 0.65);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(7,5,10,0.55)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
      return;
    }

    // Sea of glowing crowd lights with realistic soft bokeh falloff
    ctx.globalCompositeOperation = 'lighter';
    const baseRadius = viewStyle === 'arena' ? 17 : 28;
    for (let i = 0; i < crowdDots.length; i++) {
      const pt = crowdDots[i]!;
      const res = evaluateShowManifestAtTime(activeManifest, pt.u, pt.v, estimatedServerNowMs, {
        preSampledImageColors,
      });
      const x = pt.u * w;
      const y = pt.v * h;
      const radius = baseRadius * pt.size;
      const { r, g, b } = res.color;

      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, `rgba(${Math.min(255, r + 55)}, ${Math.min(255, g + 55)}, ${Math.min(255, b + 55)}, 0.95)`);
      glow.addColorStop(0.24, `rgba(${r}, ${g}, ${b}, 0.7)`);
      glow.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.16)`);
      glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }, [activeManifest, crowdDots, estimatedServerNowMs, preSampledImageColors, viewStyle]);

  return (
    <div className="space-y-8">
      {/* Real Photography Hero Header */}
      <section className="relative rounded-[28px] overflow-hidden min-h-[200px] flex items-end p-6 lg:p-8">
        <img
          src="/images/hero-festival.jpg"
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(13,9,14,0.22) 0%, rgba(13,9,14,0.68) 55%, rgba(13,9,14,0.92) 100%)',
          }}
        />
        <div className="relative z-10 w-full flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5 text-white">
            <div className="flex items-center gap-2 text-[12px] font-medium text-white/85">
              <span
                className="w-2 h-2 rounded-full"
                style={{ background: isLive ? '#FF6B52' : '#3CDCA8' }}
              />
              <span>
                {isArmedCountdown && liveManifest
                  ? `Starting in ${Math.max(1, Math.ceil((liveManifest.startAtMs - estimatedServerNowMs) / 1000))}s`
                  : isLive
                    ? 'Demo running'
                    : `${onlineCount} simulated phones ready`}
              </span>
              <span>·</span>
              <span>{event?.venue ?? 'Main Hall'}</span>
            </div>
            <h1 className="font-display text-[32px] lg:text-[40px] font-bold leading-[1.06] tracking-tight">
              {event?.name ?? 'AWS Winter Hacks 2027'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="h-11 px-4 rounded-full text-[13px] font-semibold text-white flex items-center gap-2 cursor-pointer"
              style={{
                background: 'rgba(255,255,255,0.14)',
                backdropFilter: 'blur(12px)',
                border: '1px solid rgba(255,255,255,0.22)',
              }}
            >
              <QrCode className="w-4 h-4" />
              Show Demo QR
            </button>
            <button
              type="button"
              onClick={() => setActiveView('crowd')}
              className="h-11 px-4 rounded-full text-[13px] font-semibold text-white flex items-center gap-2 cursor-pointer"
              style={{
                background: 'rgba(255,255,255,0.14)',
                backdropFilter: 'blur(12px)',
                border: '1px solid rgba(255,255,255,0.22)',
              }}
            >
              <Users className="w-4 h-4" />
              {participants.length} Simulated
            </button>
          </div>
        </div>
      </section>

      {/* Main Live Light-Field Preview (No Cartoon Phones!) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[20px] font-bold">
              {isLive && !previewOverride ? `Playing: ${liveManifest?.title}` : `Preview: ${draftTitle}`}
            </h2>
            <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              {isArmedCountdown
                ? 'Syncing all connected phones before start…'
                : isLive && !previewOverride
                  ? 'Controller simulation only. No signals are sent to phones.'
                  : previewOverride && isLive
                    ? 'Previewing new look while current show continues live.'
                    : 'How the crowd will look once you hit Go Live.'}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {isLive && (
              <button
                type="button"
                onClick={() => emergencyStop()}
                className="h-12 px-6 rounded-full text-[14px] font-bold text-white flex items-center gap-2 cursor-pointer shadow-lg"
                style={{ background: 'var(--error-solid)' }}
              >
                <Square className="w-3.5 h-3.5 fill-current" /> Stop Show
              </button>
            )}
            <button
              type="button"
              onClick={() => goLiveNow(2000)}
              className="h-12 px-7 rounded-full text-[14px] font-bold text-white flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-transform"
              style={{
                background: 'var(--brand-gradient)',
                boxShadow: '0 8px 24px var(--primary-glow)',
              }}
            >
              <Play className="w-4 h-4 fill-current" />
              {isLive ? 'Update Demo' : 'Start Demo'}
            </button>
          </div>
        </div>

        <div
          className="relative w-full aspect-[16/8.2] rounded-[26px] overflow-hidden"
          style={{ border: '1px solid var(--border-strong)', background: '#070912' }}
        >
          <canvas
            ref={canvasRef}
            width={1120}
            height={574}
            className="w-full h-full block"
          />

          {/* Armed Countdown Overlay (shows cleanly during +2s sync lead instead of looking blank) */}
          {isArmedCountdown && liveManifest && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/45 backdrop-blur-xs pointer-events-none">
              <p className="text-[12px] font-semibold uppercase tracking-[0.2em] text-white/80">
                Starting in
              </p>
              <p className="font-display text-[64px] font-bold text-white leading-none tabular-nums mt-1">
                {Math.max(1, Math.ceil((liveManifest.startAtMs - estimatedServerNowMs) / 1000))}
              </p>
            </div>
          )}

          {/* Subtle Overlay Switcher */}
          <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2 pointer-events-none">
            <span className="px-3.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-[0.18em] text-white/80 bg-black/45 border border-white/10 backdrop-blur-md">
              {isLive && !previewOverride ? 'Demo Look' : 'Crowd Preview'}
            </span>
            <div
              className="pointer-events-auto flex items-center gap-0.5 p-0.5 rounded-full backdrop-blur-md"
              style={{ background: 'rgba(0,0,0,0.48)', border: '1px solid rgba(255,255,255,0.14)' }}
            >
              {(
                [
                  { id: 'crowd', label: 'Hall' },
                  { id: 'arena', label: 'Arena' },
                  { id: 'smooth', label: 'Smooth' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setViewStyle(opt.id)}
                  className="px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors"
                  style={{
                    background: viewStyle === opt.id ? '#FFFFFF' : 'transparent',
                    color: viewStyle === opt.id ? '#100B11' : 'rgba(255,255,255,0.75)',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* One-Click Mood Cards */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-[18px] font-bold">Quick Looks</h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveView('looks')}
              className="text-[13px] font-semibold flex items-center gap-1.5 px-3 py-1.5 rounded-full cursor-pointer"
              style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}
            >
              <ImageIcon className="w-3.5 h-3.5" /> Use Photo
            </button>
            <button
              type="button"
              onClick={() => setActiveView('looks')}
              className="text-[13px] font-semibold flex items-center gap-1.5 px-3 py-1.5 rounded-full cursor-pointer"
              style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}
            >
              <Sparkles className="w-3.5 h-3.5" /> All Looks
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {QUICK_MOODS.map((m) => {
            const active = draftTitle === m.label;
            return (
              <button
                key={m.label}
                type="button"
                onClick={() => selectQuickLook(m.effect, m.label, m.palette, m.speedHz)}
                className="group relative rounded-[20px] overflow-hidden aspect-[4/5] p-3.5 flex flex-col justify-end text-left text-white cursor-pointer transition-transform hover:-translate-y-0.5 active:scale-[0.98]"
                style={{
                  background: m.gradient,
                  border: active ? '2px solid #FFFFFF' : '1px solid rgba(255,255,255,0.14)',
                }}
              >
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{ background: 'linear-gradient(180deg, transparent 35%, rgba(0,0,0,0.62) 100%)' }}
                />
                <div className="relative z-10">
                  <p className="font-display text-[14px] font-bold leading-tight">{m.label}</p>
                  <p className="text-[11px] text-white/75 mt-0.5">{m.sub}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
