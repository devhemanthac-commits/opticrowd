import React, { useState } from 'react';
import { Check, Image as ImageIcon, Play, Sparkles, Upload } from 'lucide-react';
import {
  DEFAULT_SAFETY_PROFILE,
  EFFECT_TYPES,
  evaluateEffectColor,
  mapCanvasUvToImageUv,
  rgbToHex,
  validateAiShowDraft,
  validateImageUpload,
  type CropMode,
  type EffectType,
  type ShowTimelineStep,
} from '../../../Core/src/index.ts';
import { useController } from '../context/ControllerContext';

const FRIENDLY_NAMES: Readonly<Record<EffectType, string>> = {
  SOLID: 'Solid Color',
  GRADIENT: 'Smooth Gradient',
  STAGE_ZONES: 'Color Zones (Pos)',
  SPLIT_LR: 'Split L/R (Pos)',
  RADIAL_SPOTLIGHT: 'Spotlight (Pos)',
  LR_LIGHT_TO_DARK: 'Light → Dark (L–R)',
  TB_LIGHT_TO_DARK: 'Light → Dark (Top–Bot)',
  CORNER_SPECTRUM: '4-Corner Hue (Pos)',
  WAVE: 'Sunset Wave',
  RIPPLE: 'Stage Ripple',
  RAINBOW: 'Soft Rainbow',
  SNOWFALL: 'Night Snow',
  COUNTDOWN: 'Countdown',
  CHRISTMAS_TREE: 'Holiday Tree',
  SNOWFLAKE: 'Snowflake',
  TEXT_SCROLL: '2027 Scroll',
  SPONSOR_LOGO: 'Sponsor Look',
  GENTLE_DISCO: 'Warm Pulse',
  IMAGE: 'Photo Mood',
};

function makeDemoQuadrant(): { rgba: Uint8Array; w: number; h: number } {
  const w = 64;
  const h = 36;
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const right = x >= w / 2;
      const bottom = y >= h / 2;
      let [r, g, b] = [255, 107, 82];
      if (right && !bottom) [r, g, b] = [251, 191, 73];
      else if (!right && bottom) [r, g, b] = [60, 220, 168];
      else if (right && bottom) [r, g, b] = [94, 92, 230];
      rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = 255;
    }
  }
  return { rgba, w, h };
}

/** Downsamples RGBA image into a compact 32x18 hex grid matching Fit/Fill so StageView displays the real photo. */
function buildInlineGrid(
  rgba: Uint8Array,
  imageWidth: number,
  imageHeight: number,
  cropMode: CropMode,
): { width: number; height: number; hexPixels: string[] } {
  const gw = 32;
  const gh = 18;
  const hexPixels: string[] = [];
  for (let gy = 0; gy < gh; gy++) {
    const v = (gy + 0.5) / gh;
    for (let gx = 0; gx < gw; gx++) {
      const u = (gx + 0.5) / gw;
      const m = mapCanvasUvToImageUv(u, v, imageWidth, imageHeight, cropMode, 16 / 9);
      if (m.outOfBounds) {
        hexPixels.push('#09132B');
        continue;
      }
      const ix = Math.max(0, Math.min(imageWidth - 1, Math.round(m.iu * (imageWidth - 1))));
      const iy = Math.max(0, Math.min(imageHeight - 1, Math.round(m.iv * (imageHeight - 1))));
      const off = (iy * imageWidth + ix) * 4;
      const alpha = (rgba[off + 3] ?? 255) / 255;
      const r = Math.round((rgba[off] ?? 0) * alpha + 9 * (1 - alpha));
      const g = Math.round((rgba[off + 1] ?? 0) * alpha + 19 * (1 - alpha));
      const b = Math.round((rgba[off + 2] ?? 0) * alpha + 43 * (1 - alpha));
      hexPixels.push(rgbToHex({ r, g, b }));
    }
  }
  return { width: gw, height: gh, hexPixels };
}

/** Lightweight offline natural-language prompt parser so Describe It genuinely responds to user input. */
function parseIdeaPrompt(promptText: string) {
  const lower = promptText.toLowerCase();

  // Extract total duration (seconds or minutes)
  let totalSec = 45;
  const minMatch = lower.match(/(\d+)\s*(min|minute)/);
  const secMatch = lower.match(/(\d+)\s*(s|sec|second)/);
  if (minMatch) totalSec = Math.min(180, Math.max(10, Number(minMatch[1]) * 60));
  else if (secMatch) totalSec = Math.min(180, Math.max(6, Number(secMatch[1])));

  // Pick palette from color words
  let palette: string[] = ['#140D16', '#FF6B52', '#FBBF49'];
  let title = 'Custom Crowd Show';
  if (lower.includes('blue') || lower.includes('ice') || lower.includes('arctic') || lower.includes('winter')) {
    palette = ['#09132B', '#38BDF8', '#E0F2FE'];
    title = 'Winter Ice Show';
  } else if (lower.includes('green') || lower.includes('forest') || lower.includes('emerald')) {
    palette = ['#062018', '#3CDCA8', '#D1FAE5'];
    title = 'Emerald Pulse';
  } else if (lower.includes('gold') || lower.includes('warm') || lower.includes('sunset')) {
    palette = ['#1A1014', '#D93B25', '#FBBF49'];
    title = 'Golden Sunset Show';
  } else if (lower.includes('purple') || lower.includes('violet') || lower.includes('neon')) {
    palette = ['#140A24', '#A855F7', '#FF6B52'];
    title = 'Neon Night Show';
  }

  // Pick effects mentioned in prompt (in order)
  const chosen: EffectType[] = [];
  if (lower.includes('snow') && !lower.includes('snowflake')) chosen.push('SNOWFALL');
  if (lower.includes('snowflake')) chosen.push('SNOWFLAKE');
  if (lower.includes('tree') || lower.includes('christmas')) chosen.push('CHRISTMAS_TREE');
  if (lower.includes('rainbow')) chosen.push('RAINBOW');
  if (lower.includes('wave')) chosen.push('WAVE');
  if (lower.includes('ripple')) chosen.push('RIPPLE');
  if (lower.includes('disco') || lower.includes('party') || lower.includes('pulse')) chosen.push('GENTLE_DISCO');
  if (lower.includes('2027') || lower.includes('text') || lower.includes('scroll') || lower.includes('new year')) chosen.push('TEXT_SCROLL');
  if (lower.includes('countdown')) chosen.push('COUNTDOWN');

  if (chosen.length === 0) chosen.push('WAVE', 'RIPPLE');
  const unique = [...new Set(chosen)].slice(0, 4);

  const perStepMs = Math.max(3000, Math.round((totalSec * 1000) / unique.length));
  let offset = 0;
  const timeline = unique.map((effect) => {
    const item = {
      effect,
      offsetMs: offset,
      durationMs: perStepMs,
      transitionInMs: 500,
      palette: effect === 'SNOWFALL' ? ['#09132B', '#FFFFFF'] : palette,
      parameters: {
        speedHz: effect === 'SNOWFALL' ? 0.35 : 0.5,
        seed: 2027,
        ...(effect === 'COUNTDOWN' ? { countdownFrom: 5 } : {}),
        ...(effect === 'TEXT_SCROLL' ? { text: '2027' } : {}),
      },
    };
    offset += perStepMs;
    return item;
  });

  return {
    title,
    totalDurationMs: offset,
    timeline,
    safetyProfile: { maxBrightness: 0.88, maxTransitionHz: 1.8, reducedMotion: false },
    reducedMotionFallback: { effect: 'GRADIENT', palette: [palette[0]!, palette[palette.length - 1]!] },
  };
}

export const LooksView: React.FC = () => {
  const {
    event,
    approvedMap,
    estimatedServerNowMs,
    selectQuickLook,
    goLiveNow,
    photoSource,
    photoCropMode,
    photoSampled,
    setUploadedPhoto,
    setPhotoCropMode,
    replaceDraftFromAi,
    setActiveView,
    pushToast,
  } = useController();

  const [mode, setMode] = useState<'presets' | 'photo' | 'describe'>('presets');
  const [speedHz, setSpeedHz] = useState(0.5);
  const [palA, setPalA] = useState('#FF6B52');
  const [palB, setPalB] = useState('#FBBF49');
  const [palC, setPalC] = useState('#3CDCA8');
  const [photoError, setPhotoError] = useState<string | null>(null);

  const DARK_BG_EFFECTS = new Set<EffectType>([
    'SNOWFALL',
    'COUNTDOWN',
    'CHRISTMAS_TREE',
    'SNOWFLAKE',
    'TEXT_SCROLL',
  ]);
  const getPaletteForEffect = (effect: EffectType): readonly string[] =>
    DARK_BG_EFFECTS.has(effect) ? ['#09132B', palB, palC] : [palA, palB, palC];

  // Describe state
  const [prompt, setPrompt] = useState('A calm 45-second winter show with falling snow, warm gold ripple, and a gentle countdown.');
  const [aiPlan, setAiPlan] = useState<{ title: string; steps: readonly ShowTimelineStep[] } | null>(null);

  const elapsedMs = estimatedServerNowMs % 10_000;

  const handleUsePreset = async (effect: EffectType, goLive: boolean) => {
    const label = FRIENDLY_NAMES[effect];
    const palette = getPaletteForEffect(effect);
    const step: ShowTimelineStep = {
      id: `look_${effect.toLowerCase()}_${Date.now().toString(36)}`,
      effect,
      offsetMs: 0,
      durationMs: 300_000,
      transitionInMs: 600,
      palette,
      parameters: { speedHz, directionDeg: 0, originU: 0.5, originV: 0.5, seed: 2027, text: '2027', countdownFrom: 5 },
    };
    if (goLive) {
      await goLiveNow(2000, { title: label, timeline: [step] });
      setActiveView('stage');
    } else {
      selectQuickLook(effect, label, palette, speedHz);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting same file
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Please choose a photo smaller than 5 MB.');
      return;
    }
    setPhotoError(null);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const check = validateImageUpload(bytes, img.naturalWidth, img.naturalHeight);
      if (!check.valid) {
        setPhotoError('Please choose a valid PNG, JPG, or WebP photo (under 5 MB).');
        URL.revokeObjectURL(url);
        return;
      }
      const w = Math.min(256, img.naturalWidth);
      const h = Math.max(2, Math.round((img.naturalHeight / img.naturalWidth) * w));
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const rgba = new Uint8Array(ctx.getImageData(0, 0, w, h).data.buffer);
      if (photoSource?.previewUrl && photoSource.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(photoSource.previewUrl);
      }
      setUploadedPhoto({ rgba, w, h, previewUrl: url }, photoCropMode);
      pushToast(`Photo preview for ${approvedMap?.participantCount ?? 0} simulated phones`, 'success');
    };
    img.onerror = () => {
      setPhotoError('Could not read that image. Try a PNG or JPG photo.');
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleUseDemoPhoto = () => {
    const q = makeDemoQuadrant();
    setPhotoError(null);
    setUploadedPhoto({ rgba: q.rgba, w: q.w, h: q.h, previewUrl: null }, photoCropMode);
    pushToast(`Sample mapped across ${approvedMap?.participantCount ?? 0} phones`, 'success');
  };

  const handleUsePhotoLive = async () => {
    if (!photoSource || !photoSampled) return;
    const inlineSampleGrid = buildInlineGrid(photoSource.rgba, photoSource.w, photoSource.h, photoCropMode);
    const step: ShowTimelineStep = {
      id: `look_image_${Date.now().toString(36)}`,
      effect: 'IMAGE',
      offsetMs: 0,
      durationMs: 300_000,
      transitionInMs: 500,
      palette: ['#09132B', '#FFFFFF'],
      parameters: { assetRef: photoSampled.assetHash, inlineSampleGrid },
    };
    await goLiveNow(2000, { title: 'Custom Photo Look', timeline: [step] });
    setActiveView('stage');
  };

  const handleCreateFromIdea = () => {
    const rawDraft = parseIdeaPrompt(prompt);
    const checked = validateAiShowDraft(rawDraft, {
      eventId: event?.eventId ?? 'evt_winter_hacks_2027',
      showVersion: (event?.activeShowVersion ?? 0) + 1,
      mapVersion: approvedMap?.mapVersion ?? 1,
      mappedPhoneCount: approvedMap?.participantCount ?? 0,
      authorityEpoch: event?.authorityEpoch ?? 1,
    });
    if (checked.valid && checked.sanitizedManifestDraft) {
      const m = checked.sanitizedManifestDraft;
      setAiPlan({ title: m.title, steps: m.timeline });
      replaceDraftFromAi(m.title, m.timeline, m.safetyProfile);
    } else {
      pushToast('Could not build a safe plan from that text', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] font-bold">Looks</h1>
          <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
            Pick a preset, drop a photo, or describe the vibe you want.
          </p>
        </div>

        <div className="flex p-1 rounded-full gap-1" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
          {[
            { id: 'presets', label: 'Presets' },
            { id: 'photo', label: 'From Photo' },
            { id: 'describe', label: 'Describe It' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id as typeof mode)}
              className="px-4 py-1.5 rounded-full text-[13px] font-semibold cursor-pointer"
              style={{
                background: mode === tab.id ? 'var(--cta-bg)' : 'transparent',
                color: mode === tab.id ? 'var(--cta-text)' : 'var(--text-secondary)',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mode 1: Presets */}
      {mode === 'presets' && (
        <div className="space-y-5">
          <div className="cc-panel p-4 flex flex-wrap items-center gap-6 text-[13px]">
            <label htmlFor="looks-pace" className="flex items-center gap-3">
              <span style={{ color: 'var(--text-secondary)' }}>Pace</span>
              <input
                id="looks-pace"
                name="looks-pace"
                type="range"
                min="0.15"
                max="1.8"
                step="0.05"
                value={speedHz}
                onChange={(e) => setSpeedHz(Number(e.target.value))}
                className="w-32 accent-[#FF6B52]"
              />
            </label>
            <div className="flex items-center gap-2">
              <span style={{ color: 'var(--text-secondary)' }}>Colors</span>
              <input id="looks-color-1" name="looks-color-1" aria-label="Color 1" type="color" value={palA} onChange={(e) => setPalA(e.target.value)} className="w-8 h-8 rounded-full cursor-pointer bg-transparent border-0" />
              <input id="looks-color-2" name="looks-color-2" aria-label="Color 2" type="color" value={palB} onChange={(e) => setPalB(e.target.value)} className="w-8 h-8 rounded-full cursor-pointer bg-transparent border-0" />
              <input id="looks-color-3" name="looks-color-3" aria-label="Color 3" type="color" value={palC} onChange={(e) => setPalC(e.target.value)} className="w-8 h-8 rounded-full cursor-pointer bg-transparent border-0" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {EFFECT_TYPES.filter((e) => e !== 'IMAGE').map((effect) => {
              const step = {
                id: `lk_${effect}`,
                effect,
                offsetMs: 0,
                durationMs: 10_000,
                palette: getPaletteForEffect(effect),
                parameters: { speedHz, seed: 2027, text: '2027', countdownFrom: 5 },
              };
              const cells: string[] = [];
              for (let r = 0; r < 3; r++) {
                for (let c = 0; c < 4; c++) {
                  cells.push(rgbToHex(evaluateEffectColor(step, (c + 0.5) / 4, (r + 0.5) / 3, elapsedMs)));
                }
              }
              return (
                <div key={effect} className="cc-panel p-3.5 space-y-3">
                  <div className="grid grid-cols-4 gap-1 p-1.5 rounded-2xl" style={{ background: '#09132B' }}>
                    {cells.map((hex, i) => (
                      <div key={i} className="aspect-square rounded-lg" style={{ background: hex }} />
                    ))}
                  </div>
                  <div className="space-y-2">
                    <p className="font-display text-[15px] font-bold truncate">{FRIENDLY_NAMES[effect]}</p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleUsePreset(effect, false)}
                        className="flex-1 h-8 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer"
                        style={{ background: 'var(--surface-muted)' }}
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUsePreset(effect, true)}
                        className="flex-1 h-8 px-3 rounded-full text-[11px] font-bold text-white flex items-center justify-center gap-1 cursor-pointer"
                        style={{ background: 'var(--primary)' }}
                      >
                        <Play className="w-3 h-3 fill-current" /> Play
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Mode 2: From Photo */}
      {mode === 'photo' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 cc-panel p-6 space-y-4">
            <label
              className="flex flex-col items-center justify-center gap-3 p-8 rounded-2xl border-2 border-dashed cursor-pointer text-center"
              style={{ borderColor: 'var(--border-strong)', background: 'var(--bg-subtle)' }}
            >
              <Upload className="w-7 h-7" style={{ color: 'var(--primary)' }} />
              <div>
                <p className="font-display text-[16px] font-bold">Drop a photo or logo</p>
                <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  PNG, JPG, or WebP · Each light samples one pixel
                </p>
              </div>
              <input id="photo-upload-input" name="photo-upload-input" type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handlePhotoUpload} />
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleUseDemoPhoto}
                className="flex-1 h-10 rounded-full text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                style={{ background: 'var(--surface-muted)' }}
              >
                <ImageIcon className="w-4 h-4" /> Try Sample Colors
              </button>
              <select
                id="photo-fit-mode"
                name="photo-fit-mode"
                aria-label="Photo fit mode"
                value={photoCropMode}
                onChange={(e) => setPhotoCropMode(e.target.value as CropMode)}
                className="h-10 px-3 rounded-full text-[13px]"
                style={{ background: 'var(--surface-muted)', border: '1px solid var(--border)' }}
              >
                <option value="contain">Fit</option>
                <option value="crop">Fill</option>
              </select>
            </div>

            {photoError && (
              <p className="text-[12px] p-3 rounded-xl" style={{ background: 'var(--error-soft)', color: 'var(--error-ink)' }}>
                {photoError}
              </p>
            )}
            {photoSource?.previewUrl && (
              <img src={photoSource.previewUrl} alt="" className="w-full max-h-44 object-contain rounded-xl" style={{ background: '#09132B' }} />
            )}
          </div>

          <div className="lg:col-span-7 cc-panel p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-[17px] font-bold">How Your Crowd Will Look</h2>
                <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  Sampled live across {approvedMap?.participantCount ?? 0} mapped positions ({photoCropMode === 'contain' ? 'Fit' : 'Fill'})
                </p>
              </div>
              {photoSampled && (
                <button
                  type="button"
                  onClick={handleUsePhotoLive}
                  className="h-9 px-4 rounded-full text-[12px] font-bold text-white cursor-pointer"
                  style={{ background: 'var(--brand-gradient)' }}
                >
                  Run Photo Demo
                </button>
              )}
            </div>
            <div className="relative aspect-[16/9] rounded-2xl overflow-hidden" style={{ background: '#09132B' }}>
              {photoSampled ? (
                photoSampled.assignments.map((a) => (
                  <div
                    key={a.participantId}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full"
                    style={{
                      left: `${a.u * 100}%`,
                      top: `${a.v * 100}%`,
                      background: a.hex,
                      boxShadow: `0 0 22px 6px ${a.hex}AA`,
                    }}
                  />
                ))
              ) : (
                <div className="h-full flex items-center justify-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  Upload a photo or tap &quot;Try Sample Colors&quot;
                </div>
              )}
            </div>
            {photoSampled?.warnings.map((w, i) => (
              <p key={i} className="text-[12px] p-2.5 rounded-xl" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
                {w}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Mode 3: Describe It */}
      {mode === 'describe' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 cc-panel p-6 space-y-4">
            <h2 className="font-display text-[18px] font-bold">Describe the mood</h2>
            <textarea
              id="describe-prompt"
              name="describe-prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={4}
              placeholder="e.g. 30 second blue rainbow wave followed by a 2027 countdown..."
              className="w-full p-4 rounded-2xl text-[14px] leading-relaxed"
              style={{ background: 'var(--bg)', border: '1px solid var(--border-strong)' }}
            />
            <button
              type="button"
              onClick={handleCreateFromIdea}
              className="h-11 px-6 rounded-full text-[14px] font-bold text-white flex items-center gap-2 cursor-pointer"
              style={{ background: 'var(--brand-gradient)' }}
            >
              <Sparkles className="w-4 h-4" /> Create Show Plan
            </button>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Matches duration, colors &amp; effects locally right now. Cloud AI connects when the backend goes live.
            </p>
          </div>

          <div className="lg:col-span-6 cc-panel p-6 space-y-4">
            <h2 className="font-display text-[18px] font-bold">{aiPlan?.title ?? 'Your Show Plan'}</h2>
            {!aiPlan ? (
              <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
                Try typing colors (&quot;blue&quot;, &quot;gold&quot;, &quot;green&quot;, &quot;neon&quot;), duration (&quot;30s&quot;, &quot;1 min&quot;), and effects (&quot;snow&quot;, &quot;rainbow&quot;, &quot;wave&quot;, &quot;2027&quot;, &quot;countdown&quot;).
              </p>
            ) : (
              <div className="space-y-2.5">
                {aiPlan.steps.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-2xl"
                    style={{ background: 'var(--surface-muted)' }}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="w-8 h-8 rounded-xl shrink-0"
                        style={{ background: `linear-gradient(135deg, ${s.palette[0]}, ${s.palette[s.palette.length - 1]})` }}
                      />
                      <div>
                        <p className="text-[14px] font-semibold">{FRIENDLY_NAMES[s.effect]}</p>
                        <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{Math.round(s.durationMs / 1000)} seconds</p>
                      </div>
                    </div>
                    <Check className="w-4 h-4" style={{ color: 'var(--success)' }} />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={async () => {
                    await goLiveNow(2000, {
                      title: aiPlan.title,
                      timeline: aiPlan.steps,
                      safety: { ...DEFAULT_SAFETY_PROFILE, maxBrightness: 0.88, maxTransitionHz: 1.8 },
                    });
                    setActiveView('stage');
                  }}
                  className="w-full h-11 rounded-full text-[14px] font-bold text-white cursor-pointer mt-2"
                  style={{ background: 'var(--brand-gradient)' }}
                >
                  Run Show Demo
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
