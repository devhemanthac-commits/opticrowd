import { scanClip } from './lib/scanClip.ts';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FlipHorizontal,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Scan,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeHomography4pt,
  applyHomography,
  type Homography3x3,
} from '../../Core/src/spatial/homography.ts';
import { isValidConvexQuad, distanceUV } from '../../Core/src/spatial/math.ts';
import type { ArUcoDetection, CameraObservationBatch, MarkerQuad } from '../../Core/src/contracts/types.ts';
import type { WorkerScanResponse } from './workers/scanner.worker.ts';
import { normToDisplayPx } from './lib/overlayTransform.ts';
import {
  approveMap,
  checkBackendHealth,
  closeCameraSession,
  fetchActiveMarkers,
  fetchDraftAndActiveMap,
  openOrganizerCameraSession,
  pairWithCode,
  submitObservationBatch,
  type ActiveMarkerEntry,
  type DraftMapParticipant,
  type DraftMapState,
  type ScannerSessionState,
} from './lib/scannerApi.ts';

type Screen = 'auth' | 'setup' | 'calibrate' | 'scan' | 'review' | 'success';
type CalibrationMode = 'quick' | 'anchored';

const venue = !!document.querySelector('meta[name="opticrowd-venue"]');
const DEFAULT_API = venue ? location.origin + '/api' : (import.meta.env.VITE_OPTICROWD_SYNC_URL as string | undefined) ?? 'http://127.0.0.1:8787';

export default function App() {
  const [screen, setScreen] = useState<Screen>('auth');

  // Screen 1 — Auth / Pairing
  const [apiBase, setApiBase] = useState(DEFAULT_API);
  const [eventId, setEventId] = useState('evt_winter_hacks_2027');
  const [zoneId, setZoneId] = useState('ZONE_A');
  const [orgToken, setOrgToken] = useState('');
  const [healthStatus, setHealthStatus] = useState<'idle' | 'ok' | 'err'>('idle');
  const [healthLatency, setHealthLatency] = useState(0);
  const [cameraSupported] = useState(() => Boolean(navigator.mediaDevices?.getUserMedia));
  const [authError, setAuthError] = useState<string | null>(null);
  const [session, setSession] = useState<ScannerSessionState | null>(null);
  const [expectedMarkers, setExpectedMarkers] = useState<readonly ActiveMarkerEntry[]>([]);

  // Screen 2 — Camera Setup
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [targetRes, setTargetRes] = useState<'720p' | '1080p' | '480p'>('720p');
  const [camError, setCamError] = useState<string | null>(null);
  const [videoDims, setVideoDims] = useState({ w: 1280, h: 720 });
  const [zoomCap, setZoomCap] = useState<{ min: number; max: number; step: number } | null>(null);
  const [zoomVal, setZoomVal] = useState(1);
  const [exposureCap, setExposureCap] = useState<{ min: number; max: number; step: number } | null>(null);
  const [exposureVal, setExposureVal] = useState(0);
  const [focusLocked, setFocusLocked] = useState<boolean | null>(null);

  // Screen 3 — Calibration
  const [calMode, setCalMode] = useState<CalibrationMode>('quick');
  const [anchorHomography, setAnchorHomography] = useState<Homography3x3 | null>(null);
  const [baselineAnchors, setBaselineAnchors] = useState<Map<number, readonly [number, number]>>(new Map());
  const [anchorError, setAnchorError] = useState<string | null>(null);

  // Screen 4 — Live Scanner
  const [scanning, setScanning] = useState(true);
  const [fps, setFps] = useState(0);
  const [stableList, setStableList] = useState<readonly ArUcoDetection[]>([]);
  const [rawList, setRawList] = useState<readonly ArUcoDetection[]>([]);
  const [duplicateIds, setDuplicateIds] = useState<readonly number[]>([]);
  const [cameraMoved, setCameraMoved] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  // Screen 5 — Map Review
  const [draftMap, setDraftMap] = useState<DraftMapState | null>(null);
  const [previousMap, setPreviousMap] = useState<Record<string, DraftMapParticipant>>({});
  const [editableParticipants, setEditableParticipants] = useState<Record<string, DraftMapParticipant>>({});
  const [draggingPid, setDraggingPid] = useState<string | null>(null);
  const [showPrevCompare, setShowPrevCompare] = useState(false);
  const [approvedVersion, setApprovedVersion] = useState<number | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const busyRef = useRef(false);
  const seqRef = useRef(0);
  const frameCountRef = useRef(0);
  const fpsWindowStartRef = useRef(performance.now());
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const mapBoxRef = useRef<HTMLDivElement | null>(null);
  const latestRawRef = useRef<readonly ArUcoDetection[]>([]);
  const latestStableRef = useRef<readonly ArUcoDetection[]>([]);
  const latestDupRef = useRef<readonly number[]>([]);
  const pairAttemptedRef = useRef(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    wakeLockRef.current?.release().catch(() => {});
    wakeLockRef.current = null;
  }, []);

  const startCamera = useCallback(async (nextFacing: 'environment' | 'user', resMode: '720p' | '1080p' | '480p') => {
    stopCamera();
    setCamError(null);
    const dims = resMode === '1080p' ? { w: 1920, h: 1080 } : resMode === '480p' ? { w: 640, h: 480 } : { w: 1280, h: 720 };
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: nextFacing },
          width: { ideal: dims.w },
          height: { ideal: dims.h },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
        const vw = videoRef.current.videoWidth || dims.w;
        const vh = videoRef.current.videoHeight || dims.h;
        setVideoDims({ w: vw, h: vh });
      }
      // Feature-detect optional camera controls (zoom, exposure, focus)
      const track = stream.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() ?? {}) as Record<string, unknown>;
      if (caps['zoom'] && typeof caps['zoom'] === 'object') {
        const z = caps['zoom'] as { min: number; max: number; step?: number };
        setZoomCap({ min: z.min, max: z.max, step: z.step ?? 0.1 });
        setZoomVal(z.min);
      } else {
        setZoomCap(null);
      }
      if (caps['exposureCompensation'] && typeof caps['exposureCompensation'] === 'object') {
        const e = caps['exposureCompensation'] as { min: number; max: number; step?: number };
        setExposureCap({ min: e.min, max: e.max, step: e.step ?? 0.1 });
        setExposureVal(0);
      } else {
        setExposureCap(null);
      }
      const focusModes = Array.isArray(caps['focusMode']) ? caps['focusMode'] : [];
      if (focusModes.includes('manual') || focusModes.includes('single-shot')) {
        setFocusLocked(false);
      } else {
        setFocusLocked(null);
      }
      // Wake Lock during active scanner screens
      const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
      nav.wakeLock?.request('screen').then((s) => { wakeLockRef.current = s; }).catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Camera permission denied.';
      setCamError(`${msg} Allow camera access in browser settings and retry.`);
    }
  }, [stopCamera]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopCamera();
      workerRef.current?.terminate();
    };
  }, [stopCamera]);

  // Auto-pair when opened via Controller QR (?api=...&eventId=...&session=...&pair=...)
  useEffect(() => {
    if (pairAttemptedRef.current) return;
    const params = new URLSearchParams(venue ? location.hash.slice(1) : location.search);
    const pairCode = params.get('pair');
    const urlEventId = params.get('eventId');
    const urlSession = params.get('session');
    const urlApi = venue ? DEFAULT_API : params.get('api') ?? DEFAULT_API;
    if (pairCode && urlEventId && urlSession) {
      pairAttemptedRef.current = true;
      if (venue) history.replaceState(null, '', location.pathname);
      setApiBase(urlApi);
      setEventId(urlEventId);
      pairWithCode(urlApi, urlEventId, urlSession, pairCode)
        .then(async (sess) => {
          setSession(sess);
          setZoneId(sess.zoneId);
          const markers = await fetchActiveMarkers(sess);
          setExpectedMarkers(markers);
          setScreen('setup');
          if (cameraSupported) await startCamera('environment', '720p');
        })
        .catch((err) => setAuthError(err instanceof Error ? err.message : 'Pairing failed.'));
    }
  }, [startCamera]);

  const handleHealthCheck = async () => {
    const res = await checkBackendHealth(apiBase);
    setHealthStatus(res.ok ? 'ok' : 'err');
    setHealthLatency(res.latencyMs);
  };

  const handleOrganizerConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!orgToken.trim()) {
      setAuthError('Enter your organiser token (or scan the Connect Scanner QR from the controller).');
      return;
    }
    try {
      const sess = await openOrganizerCameraSession(apiBase, eventId, zoneId, orgToken.trim());
      setSession(sess);
      const markers = await fetchActiveMarkers(sess);
      setExpectedMarkers(markers);
      setScreen('setup');
      await startCamera(facing, targetRes);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to open camera session.');
    }
  };

  // Lazy-load Web Worker ONLY when entering calibrate / scan screens
  useEffect(() => {
    if (screen !== 'calibrate' && screen !== 'scan') return;
    if (!workerRef.current) {
      workerRef.current = new Worker(new URL('./workers/scanner.worker.ts', import.meta.url), { type: 'module' });
    }
    const worker = workerRef.current;
    worker.onmessage = (e: MessageEvent<WorkerScanResponse>) => {
      busyRef.current = false;
      const msg = e.data;
      latestRawRef.current = msg.raw;
      latestStableRef.current = msg.stabilized;
      latestDupRef.current = msg.duplicateMarkerIds;
      setRawList(msg.raw);
      setStableList(msg.stabilized);
      setDuplicateIds(msg.duplicateMarkerIds);

      // Anchor drift check (anchors 0..3)
      if (baselineAnchors.size > 0) {
        let moved = false;
        for (const d of msg.raw) {
          const base = baselineAnchors.get(d.markerId);
          if (base && distanceUV(base, [d.u, d.v]) > 0.025) moved = true;
        }
        setCameraMoved(moved);
      }

      // Update live FPS readout once every 500ms
      frameCountRef.current += 1;
      const now = performance.now();
      if (now - fpsWindowStartRef.current >= 500) {
        setFps(Math.round((frameCountRef.current * 1000) / (now - fpsWindowStartRef.current)));
        frameCountRef.current = 0;
        fpsWindowStartRef.current = now;
      }

      drawOverlay(msg.raw, msg.stabilized, msg.duplicateMarkerIds);
    };

    const drawOverlay = (
      raw: readonly ArUcoDetection[],
      stab: readonly ArUcoDetection[],
      dups: readonly number[],
    ) => {
      const canvas = overlayRef.current;
      const video = videoRef.current;
      if (!canvas || !video) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const cw = Math.round(rect.width * dpr);
      const ch = Math.round(rect.height * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      const vw = video.videoWidth || videoDims.w;
      const vh = video.videoHeight || videoDims.h;
      const mirrored = facing === 'user';
      const stableIds = new Set(stab.map((s) => s.markerId));
      const dupSet = new Set(dups);
      const expectedIds = new Set(expectedMarkers.map((m) => m.markerId).filter((x): x is number => x !== null));

      for (const det of raw) {
        const isAnchor = det.markerId <= 3;
        const isDup = dupSet.has(det.markerId);
        const isUnmatched = !isAnchor && expectedIds.size > 0 && !expectedIds.has(det.markerId);
        const isStable = stableIds.has(det.markerId);

        const color = isAnchor
          ? '#38BDF8'
          : isDup || isUnmatched || det.trackingState !== 'normal'
            ? '#EF4444'
            : isStable
              ? '#22C55E'
              : '#F59E0B';

        const pts = det.corners.map(([u, v]) =>
          normToDisplayPx(u, v, vw, vh, rect.width, rect.height, mirrored),
        );
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(pts[0]![0], pts[0]![1]);
        for (let i = 1; i < 4; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
        ctx.closePath();
        ctx.stroke();

        const [cx, cy] = normToDisplayPx(det.u, det.v, vw, vh, rect.width, rect.height, mirrored);
        ctx.beginPath();
        ctx.moveTo(cx - 8, cy);
        ctx.lineTo(cx + 8, cy);
        ctx.moveTo(cx, cy - 8);
        ctx.lineTo(cx, cy + 8);
        ctx.stroke();

        const label = isAnchor ? `ANCHOR #${det.markerId}` : isDup ? `DUP #${det.markerId}` : `ID #${det.markerId}`;
        ctx.fillStyle = color;
        ctx.font = 'bold 12px Inter, system-ui, sans-serif';
        ctx.fillRect(cx - 32, cy - 28, 64, 18);
        ctx.fillStyle = '#09132B';
        ctx.textAlign = 'center';
        ctx.fillText(label, cx, cy - 15);
      }
    };

    return () => {
      worker.onmessage = null;
    };
  }, [screen, facing, videoDims, expectedMarkers, baselineAnchors]);

  // Continuous single-frame-in-flight detection loop (paused when hidden/paused)
  useEffect(() => {
    if ((screen !== 'calibrate' && screen !== 'scan') || !scanning) return;
    let raf = 0;
    const pump = () => {
      if (document.hidden) return;
      const video = videoRef.current;
      const worker = workerRef.current;
      if (video && worker && !busyRef.current && video.readyState >= 2) {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (vw > 0 && vh > 0) {
          if (videoDims.w !== vw || videoDims.h !== vh) setVideoDims({ w: vw, h: vh });
          let cap = captureCanvasRef.current;
          if (!cap) {
            cap = document.createElement('canvas');
            captureCanvasRef.current = cap;
          }
          // Keep max processing width 1280 for responsive mobile FPS
          const scale = Math.min(1, 1280 / vw);
          const pw = Math.round(vw * scale);
          const ph = Math.round(vh * scale);
          if (cap.width !== pw || cap.height !== ph) { cap.width = pw; cap.height = ph; }
          const ctx = cap.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, pw, ph);
            const imgData = ctx.getImageData(0, 0, pw, ph);
            busyRef.current = true;
            worker.postMessage(
              {
                type: 'scan',
                buffer: imgData.data.buffer,
                width: pw,
                height: ph,
                minFrames: 3,
                forceSnapshot: true,
              },
              [imgData.data.buffer],
            );
          }
        }
      }
      raf = requestAnimationFrame(pump);
    };
    raf = requestAnimationFrame(pump);
    return () => cancelAnimationFrame(raf);
  }, [screen, scanning, videoDims.w, videoDims.h]);

  // Stop scanning when tab backgrounded
  useEffect(() => {
    const onVis = () => { if (document.hidden) setScanning(false); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const handleApplyZoom = (val: number) => {
    setZoomVal(val);
    const track = streamRef.current?.getVideoTracks()[0];
    track?.applyConstraints({ advanced: [{ zoom: val } as MediaTrackConstraintSet] }).catch(() => {});
  };

  const handleApplyExposure = (val: number) => {
    setExposureVal(val);
    const track = streamRef.current?.getVideoTracks()[0];
    track?.applyConstraints({ advanced: [{ exposureCompensation: val } as MediaTrackConstraintSet] }).catch(() => {});
  };

  const handleCalibrateAnchors = () => {
    setAnchorError(null);
    const raw = latestRawRef.current;
    const findAnchor = (id: number) => raw.find((d) => d.markerId === id);
    const a0 = findAnchor(0), a1 = findAnchor(1), a2 = findAnchor(2), a3 = findAnchor(3);
    if (!a0 || !a1 || !a2 || !a3) {
      setAnchorError('Need all 4 fixed anchors visible: #0 (TL), #1 (TR), #2 (BR), #3 (BL).');
      return;
    }
    const quad: MarkerQuad = [[a0.u, a0.v], [a1.u, a1.v], [a2.u, a2.v], [a3.u, a3.v]];
    if (!isValidConvexQuad(quad, 0.05)) {
      setAnchorError('Anchor geometry is degenerate or too small. Reposition camera.');
      return;
    }
    const H = computeHomography4pt(quad, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    if (!H) {
      setAnchorError('Could not compute valid perspective transform.');
      return;
    }
    setAnchorHomography(H);
    setBaselineAnchors(new Map([[0, [a0.u, a0.v]], [1, [a1.u, a1.v]], [2, [a2.u, a2.v]], [3, [a3.u, a3.v]]]));
    setCalMode('anchored');
    workerRef.current?.postMessage({ type: 'reset' });
    setScreen('scan');
  };

  const handleCaptureMap = async (clip?: File) => {
    if (!session) return;
    setCapturing(true);
    setScanError(null);
    try {
      const fromClip = clip ? await scanClip(clip) : null;
      const stable = fromClip?.detections ?? latestStableRef.current;
      const dups = fromClip ? [] : latestDupRef.current;
      if (stable.length === 0) {
        setScanError('No stabilized attendee markers detected yet. Hold phones steady facing the camera.');
        setCapturing(false);
        return;
      }
      if (dups.length > 0) {
        setScanError(`Duplicate marker ID(s) detected: ${dups.join(', ')}. Resolve duplicates before capturing.`);
        setCapturing(false);
        return;
      }

      // Optionally map through calibrated 4-anchor homography
      const detections: ArUcoDetection[] = stable.map((d) => {
        if (calMode === 'anchored' && anchorHomography) {
          const mapped = applyHomography(anchorHomography, d.u, d.v);
          if (mapped && mapped[0] >= 0 && mapped[0] <= 1 && mapped[1] >= 0 && mapped[1] <= 1) {
            return { ...d, u: mapped[0], v: mapped[1] };
          }
        }
        return d;
      });

      const batch: CameraObservationBatch = {
        schemaVersion: '1.0',
        eventId: session.eventId,
        zoneId: session.zoneId,
        cameraSessionId: session.sessionId,
        idempotencyKey: Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''),
        seq: ++seqRef.current,
        capturedAtMs: Date.now(),
        frame: 'view-normalized',
        captureMode: 'SNAPSHOT',
        cameraMeta: {
          widthPx: fromClip?.w ?? videoDims.w,
          heightPx: fromClip?.h ?? videoDims.h,
          facing: facing === 'user' ? 'front' : 'rear',
          deviceOrientationDeg: Number(screenOrientationDeg()),
          focusLocked: focusLocked ?? undefined,
        },
        anchors: [...baselineAnchors.entries()].map(([anchorId, [u, v]]) => ({
          anchorId: `ANCHOR_${anchorId}`,
          u,
          v,
          corners: [[u, v], [u, v], [u, v], [u, v]],
          confidence: 'normal' as const,
        })),
        detections,
        rejectedCount: 0,
      };

      const res = await submitObservationBatch(session, batch);
      if (!res.draftMap?.acceptedCount) throw new Error('No current event markers matched. Check the event and rescan the marker screens.');
      if (session.role === 'camera-session') {
        setDraftMap(res.draftMap);
        setEditableParticipants({ ...res.draftMap.participants });
        setApprovedVersion(res.draftMap.draftVersion);
        setScanning(false);
        stopCamera();
        setScreen('success');
        await closeCameraSession(session);
        return;
      }
      const mapState = await fetchDraftAndActiveMap(session);
      setPreviousMap(mapState.activeMap?.participants ?? {});
      setDraftMap(res.draftMap);
      setEditableParticipants({ ...(res.draftMap?.participants ?? {}) });
      setScanning(false);
      setScreen('review');
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Failed to submit observations.');
    } finally {
      setCapturing(false);
    }
  };

  const handleFlipHorizontal = () => {
    setEditableParticipants((prev) => {
      const next: Record<string, DraftMapParticipant> = {};
      for (const [k, p] of Object.entries(prev)) {
        next[k] = { ...p, u: Math.max(0, Math.min(1, 1 - p.u)) };
      }
      return next;
    });
  };

  const handleApproveMap = async () => {
    if (!session) return;
    setReviewError(null);
    if (session.role !== 'organizer') {
      // Camera-only paired session submits draft for organizer approval in controller-web
      stopCamera();
      await closeCameraSession(session);
      setApprovedVersion(draftMap?.draftVersion ?? null);
      setScreen('success');
      return;
    }
    try {
      const res = await approveMap(session, editableParticipants);
      setApprovedVersion(res.mapVersion);
      stopCamera();
      await closeCameraSession(session);
      setScreen('success');
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Map approval failed.');
    }
  };

  const handleExitAll = async () => {
    stopCamera();
    if (session) await closeCameraSession(session);
    setSession(null);
    setScreen('auth');
  };

  const screenOrientationDeg = () => {
    try { return (window.screen.orientation?.angle ?? 0); } catch { return 0; }
  };

  const expectedCount = expectedMarkers.length;
  const stableCount = stableList.filter((d) => expectedMarkers.some((m) => m.markerId === d.markerId) || expectedMarkers.length === 0).length;
  const missingCount = Math.max(0, expectedCount - stableCount);

  // ── SCREEN 1: ORGANIZER AUTH / PAIRING ──────────────────────────────
  if (venue && screen === 'auth') {
    return <main className="mx-auto max-w-md min-h-screen flex flex-col justify-center p-6 gap-4">
      <h1 className="font-bold text-2xl">OptiCrowd Scanner</h1>
      {authError && <p role="alert" className="text-red-300">{authError}</p>}
      <p>{pairAttemptedRef.current && !authError ? 'Pairing with the controller...' : 'Choose Pair Scanner on the controller and scan a fresh QR with this phone.'}</p>
    </main>;
  }

  if (screen === 'setup' && (!cameraSupported || camError) && session?.role === 'camera-session') {
    return <main className="mx-auto max-w-md min-h-screen flex flex-col justify-center p-6 gap-5">
      <Camera className="w-9 h-9 text-orange-400" />
      <p className="text-xs font-bold uppercase tracking-widest text-orange-300">Scanner / {session.eventName}</p>
      <h1 className="text-3xl font-bold">Map the screens</h1>
      <p>Record a steady 2-3 second video with the rear camera. Keep all {expectedCount || ''} black and white markers in view, with the stage at the top.</p>
      <p className="text-sm text-white/70">Only marker positions are sent to the controller. The video stays on this phone.</p>
      {scanError && <p role="alert" className="text-red-300">{scanError}</p>}
      <label className="block p-4 bg-[#FF6848] rounded-xl text-center font-bold cursor-pointer">
        {capturing ? 'Reading markers...' : 'Record marker video'}
        <input type="file" accept="video/*" capture="environment" disabled={capturing} className="sr-only"
          onChange={e => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (file) void handleCaptureMap(file);
          }} />
      </label>
      <p className="text-sm text-white/70">After recording, approve the map on the computer. Keep the other phones awake.</p>
    </main>;
  }

  if (screen === 'auth') {
    return (
      <div className="min-h-screen safe-top safe-bottom px-5 py-6 flex flex-col justify-center bg-[#09132B]">
        <div className="max-w-[440px] w-full mx-auto space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#FF6848] flex items-center justify-center">
              <Scan className="w-6 h-6 text-white" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#FF9B82]">OptiCrowd</p>
              <h1 className="text-[24px] font-bold leading-tight">Scanner</h1>
            </div>
          </div>

          <form onSubmit={handleOrganizerConnect} className="rounded-[22px] bg-[#111C38] border border-white/10 p-5 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="sc-api" className="text-[12px] font-semibold text-white/70">Sync Server URL</label>
              <div className="flex gap-2">
                <input
                  id="sc-api"
                  type="url"
                  value={apiBase}
                  onChange={(e) => { setApiBase(e.target.value); setHealthStatus('idle'); }}
                  className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#09132B] border border-white/20 text-[14px]"
                />
                <button
                  type="button"
                  onClick={handleHealthCheck}
                  className="min-h-[44px] px-3.5 rounded-xl bg-white/10 text-[12px] font-semibold cursor-pointer"
                >
                  Check
                </button>
              </div>
              {healthStatus !== 'idle' && (
                <p className={`text-[12px] ${healthStatus === 'ok' ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                  {healthStatus === 'ok' ? `Connected · ${healthLatency} ms` : 'Server unreachable'}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <label htmlFor="sc-event" className="text-[12px] font-semibold text-white/70">Event ID</label>
                <input
                  id="sc-event"
                  value={eventId}
                  onChange={(e) => setEventId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#09132B] border border-white/20 text-[13px]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="sc-zone" className="text-[12px] font-semibold text-white/70">Zone</label>
                <select
                  id="sc-zone"
                  value={zoneId}
                  onChange={(e) => setZoneId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#09132B] border border-white/20 text-[13px]"
                >
                  <option value="ZONE_A">ZONE_A</option>
                  <option value="ZONE_B">ZONE_B</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sc-tok" className="text-[12px] font-semibold text-white/70">Organiser Token (or scan Controller Pairing QR)</label>
              <input
                id="sc-tok"
                type="password"
                value={orgToken}
                onChange={(e) => setOrgToken(e.target.value)}
                placeholder="Private organiser token"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#09132B] border border-white/20 text-[14px]"
              />
            </div>

            <div className="flex items-center justify-between text-[12px] px-3 py-2 rounded-xl bg-white/5">
              <span className="text-white/70">Camera API</span>
              <span className={cameraSupported ? 'text-[#22C55E] font-semibold' : 'text-[#EF4444] font-semibold'}>
                {cameraSupported ? 'Supported' : 'Unavailable (use HTTPS)'}
              </span>
            </div>

            {authError && (
              <div role="alert" className="rounded-xl p-3 bg-[#EF4444]/15 border border-[#EF4444]/40 text-[13px] text-[#FCA5A5]">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={!cameraSupported}
              className="w-full min-h-[48px] rounded-xl bg-[#FF6848] font-bold text-[15px] text-white cursor-pointer disabled:opacity-50"
            >
              Open Camera Setup
            </button>
          </form>

          <p className="text-[11px] text-center text-white/55">
            All computer vision runs locally on this device. No video frames or photos are ever uploaded.
          </p>
        </div>
      </div>
    );
  }

  // ── SHARED FULLSCREEN VIDEO PREVIEW (Setup / Calibrate / Live Scan) ──
  const inCameraScreen = screen === 'setup' || screen === 'calibrate' || screen === 'scan';
  if (inCameraScreen) {
    return (
      <div className="fixed inset-0 bg-black overflow-hidden select-none">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`absolute inset-0 w-full h-full object-cover ${facing === 'user' ? 'scale-x-[-1]' : ''}`}
        />
        <canvas ref={overlayRef} className="absolute inset-0 w-full h-full pointer-events-none" />

        {/* Top Floating Status Bar */}
        <div className="absolute top-0 left-0 right-0 safe-top px-3 flex items-center justify-between gap-2 z-20">
          <div className="px-3 py-2 rounded-full bg-[#09132B]/80 backdrop-blur-md border border-white/15 text-[12px] font-semibold flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${duplicateIds.length > 0 ? 'bg-[#EF4444]' : cameraMoved ? 'bg-[#F59E0B]' : 'bg-[#22C55E]'}`} />
            {screen === 'scan' ? (
              <span>{stableCount}/{expectedCount || '?'} stable · {fps} FPS</span>
            ) : (
              <span>{session?.eventName} · {videoDims.w}×{videoDims.h}</span>
            )}
          </div>
          <button
            type="button"
            onClick={handleExitAll}
            className="min-h-[44px] px-3.5 rounded-full bg-[#09132B]/85 backdrop-blur-md border border-white/20 text-[13px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <X className="w-4 h-4" /> Exit
          </button>
        </div>

        {/* Warnings */}
        {(camError || scanError || anchorError || duplicateIds.length > 0 || cameraMoved) && (
          <div className="absolute top-20 left-3 right-3 z-20 space-y-2">
            {camError && <div className="rounded-xl p-3 bg-[#EF4444]/90 text-[13px] font-medium">{camError}</div>}
            {anchorError && <div className="rounded-xl p-3 bg-[#F59E0B]/95 text-[#09132B] text-[13px] font-semibold">{anchorError}</div>}
            {scanError && <div className="rounded-xl p-3 bg-[#EF4444]/90 text-[13px] font-medium">{scanError}</div>}
            {duplicateIds.length > 0 && (
              <div className="rounded-xl p-2.5 bg-[#EF4444]/90 text-[12px] font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" /> Duplicate marker(s): {duplicateIds.join(', ')}
              </div>
            )}
            {cameraMoved && (
              <div className="rounded-xl p-2.5 bg-[#F59E0B]/95 text-[#09132B] text-[12px] font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" /> Camera shifted from anchors — recalibrate recommended.
              </div>
            )}
          </div>
        )}

        {/* Bottom Glass Panel per Camera Screen */}
        <div className="absolute bottom-0 left-0 right-0 safe-bottom px-3 pb-3 z-20">
          {screen === 'setup' && (
            <div className="rounded-[22px] bg-[#111C38]/90 backdrop-blur-lg border border-white/15 p-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = facing === 'environment' ? 'user' : 'environment';
                    setFacing(next);
                    void startCamera(next, targetRes);
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl bg-white/10 text-[13px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-4 h-4" /> {facing === 'environment' ? 'Rear' : 'Front'}
                </button>
                {(['480p', '720p', '1080p'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => { setTargetRes(r); void startCamera(facing, r); }}
                    className={`min-h-[44px] px-3 rounded-xl text-[13px] font-semibold cursor-pointer ${targetRes === r ? 'bg-[#FF6848] text-white' : 'bg-white/10'}`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              {zoomCap && (
                <label className="block text-[12px] text-white/80">
                  Zoom ({zoomVal.toFixed(1)}×)
                  <input type="range" min={zoomCap.min} max={zoomCap.max} step={zoomCap.step} value={zoomVal} onChange={(e) => handleApplyZoom(Number(e.target.value))} className="w-full" />
                </label>
              )}
              {exposureCap && (
                <label className="block text-[12px] text-white/80">
                  Exposure ({exposureVal.toFixed(1)})
                  <input type="range" min={exposureCap.min} max={exposureCap.max} step={exposureCap.step} value={exposureVal} onChange={(e) => handleApplyExposure(Number(e.target.value))} className="w-full" />
                </label>
              )}
              <button
                type="button"
                onClick={() => setScreen('calibrate')}
                className="w-full min-h-[48px] rounded-xl bg-[#FF6848] font-bold text-[15px] cursor-pointer"
              >
                Continue to Calibration
              </button>
            </div>
          )}

          {screen === 'calibrate' && (
            <div className="rounded-[22px] bg-[#111C38]/90 backdrop-blur-lg border border-white/15 p-4 space-y-3">
              <p className="text-[12px] font-bold uppercase tracking-wider text-white/70">Select Calibration Mode</p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => { setCalMode('quick'); setBaselineAnchors(new Map()); setAnchorHomography(null); setScanning(true); setScreen('scan'); }}
                  className="min-h-[54px] p-3 rounded-xl bg-[#FF6848] font-bold text-[14px] cursor-pointer text-left"
                >
                  Quick Scan
                  <span className="block text-[11px] font-normal opacity-90">4-phone observer view</span>
                </button>
                <button
                  type="button"
                  onClick={handleCalibrateAnchors}
                  className="min-h-[54px] p-3 rounded-xl bg-white/12 border border-white/20 font-bold text-[14px] cursor-pointer text-left"
                >
                  Anchored Scan
                  <span className="block text-[11px] font-normal opacity-80">Markers #0–#3 planar</span>
                </button>
              </div>
              <p className="text-[11px] text-white/65">Detected right now: {rawList.length} marker(s). Quick Scan needs zero physical anchors.</p>
            </div>
          )}

          {screen === 'scan' && (
            <div className="rounded-[22px] bg-[#111C38]/90 backdrop-blur-lg border border-white/15 p-3.5 space-y-2.5">
              <div className="flex justify-between text-[12px] text-white/80 px-1">
                <span>Expected: <strong>{expectedCount}</strong></span>
                <span className="text-[#22C55E]">Stable: <strong>{stableCount}</strong></span>
                <span className={missingCount > 0 ? 'text-[#F59E0B]' : 'text-[#22C55E]'}>Missing: <strong>{missingCount}</strong></span>
                <span>{calMode === 'anchored' ? 'Anchored' : 'Quick'}</span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setScanning((v) => !v)}
                  className="min-h-[48px] px-4 rounded-xl bg-white/12 font-semibold text-[13px] flex items-center gap-1.5 cursor-pointer"
                >
                  {scanning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {scanning ? 'Pause' : 'Start'}
                </button>
                <button
                  type="button"
                  disabled={capturing}
                  onClick={() => void handleCaptureMap()}
                  className="flex-1 min-h-[52px] rounded-xl bg-[#FF6848] font-bold text-[16px] text-white cursor-pointer disabled:opacity-50"
                >
                  {capturing ? 'Submitting…' : 'Capture Map'}
                </button>
                <button
                  type="button"
                  onClick={() => { workerRef.current?.postMessage({ type: 'reset' }); setScreen('calibrate'); }}
                  aria-label="Recalibrate"
                  className="min-h-[48px] px-3.5 rounded-xl bg-white/12 flex items-center justify-center cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── SCREEN 5: MAP REVIEW ─────────────────────────────────────────────
  if (screen === 'review') {
    const entries = Object.values(editableParticipants);
    const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingPid || !mapBoxRef.current) return;
      const rect = mapBoxRef.current.getBoundingClientRect();
      const u = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
      const v = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height));
      setEditableParticipants((prev) => ({
        ...prev,
        [draggingPid]: { ...prev[draggingPid]!, u, v, mappingSource: 'MANUAL_ADJUSTED' },
      }));
    };

    return (
      <div className="min-h-screen safe-top safe-bottom px-4 py-5 bg-[#09132B] flex flex-col gap-4 max-w-[760px] mx-auto">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF9B82]">Map Review</p>
            <h1 className="text-[22px] font-bold">{entries.length} / {draftMap?.expectedCount ?? entries.length} phones mapped</h1>
          </div>
          <button type="button" onClick={handleFlipHorizontal} className="min-h-[44px] px-3 rounded-xl bg-[#111C38] border border-white/15 text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer">
            <FlipHorizontal className="w-4 h-4" /> Flip L/R
          </button>
        </div>

        {(draftMap?.warnings ?? []).map((w, i) => (
          <div key={i} className="rounded-xl p-3 bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[12px] text-[#FDE68A]">{w}</div>
        ))}
        {reviewError && <div className="rounded-xl p-3 bg-[#EF4444]/15 border border-[#EF4444]/40 text-[13px] text-[#FCA5A5]">{reviewError}</div>}

        <div
          ref={mapBoxRef}
          onPointerMove={onPointerMove}
          onPointerUp={() => setDraggingPid(null)}
          onPointerLeave={() => setDraggingPid(null)}
          className="relative aspect-[16/10] w-full rounded-[22px] bg-[#111C38] border border-white/15 overflow-hidden touch-none select-none"
        >
          <div className="absolute top-2.5 left-1/2 -translate-x-1/2 text-[10px] uppercase tracking-widest text-white/50">Observer View · Top = Stage</div>
          {showPrevCompare && Object.values(previousMap).map((p) => (
            <div
              key={`prev-${p.participantId}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full border-2 border-dashed border-white/40 pointer-events-none"
              style={{ left: `${p.u * 100}%`, top: `${p.v * 100}%` }}
            />
          ))}
          {entries.map((p) => (
            <div
              key={p.participantId}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDraggingPid(p.participantId); }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-12 h-12 rounded-2xl bg-[#FF6848] border-2 border-white flex flex-col items-center justify-center shadow-lg cursor-grab active:cursor-grabbing"
              style={{ left: `${p.u * 100}%`, top: `${p.v * 100}%` }}
            >
              <span className="text-[11px] font-bold">#{p.markerId ?? '?'}</span>
              {p.suggestedSlot && <span className="text-[9px] font-semibold opacity-90">{p.suggestedSlot}</span>}
            </div>
          ))}
        </div>

        <div className="space-y-2">
          {entries.map((p) => (
            <div key={p.participantId} className="flex items-center justify-between p-3 rounded-xl bg-[#111C38] text-[12px]">
              <div>
                <strong>Marker #{p.markerId}</strong> {p.suggestedSlot ? `→ ${p.suggestedSlot}` : ''}
                <span className="block text-white/60">({p.u.toFixed(3)}, {p.v.toFixed(3)}) · ±{p.uncertainty.toFixed(3)} · {p.mappingSource}</span>
              </div>
              <button
                type="button"
                aria-label="Remove detection"
                onClick={() => setEditableParticipants((prev) => { const n = { ...prev }; delete n[p.participantId]; return n; })}
                className="min-h-[40px] px-2.5 rounded-lg bg-[#EF4444]/20 text-[#FCA5A5] cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2.5 pt-2">
          <button type="button" onClick={() => setShowPrevCompare((v) => !v)} className="min-h-[44px] px-3.5 rounded-xl bg-white/10 text-[13px] font-semibold cursor-pointer">
            {showPrevCompare ? 'Hide Previous' : 'Compare Previous'}
          </button>
          <button type="button" onClick={() => { setScanning(true); setScreen('scan'); }} className="min-h-[44px] px-4 rounded-xl bg-white/10 text-[13px] font-semibold flex items-center gap-1.5 cursor-pointer">
            <RefreshCw className="w-4 h-4" /> Rescan Missing
          </button>
          <button type="button" onClick={handleExitAll} className="min-h-[44px] px-4 rounded-xl bg-[#EF4444]/25 text-[#FCA5A5] text-[13px] font-semibold cursor-pointer">
            Reject
          </button>
          <button type="button" onClick={() => void handleApproveMap()} className="flex-1 min-h-[48px] rounded-xl bg-[#22C55E] text-[#09132B] font-bold text-[15px] cursor-pointer flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-5 h-5" />
            {session?.role === 'organizer' ? 'Approve Map' : 'Send Draft to Controller'}
          </button>
        </div>
      </div>
    );
  }

  // ── SCREEN 6: MAPPING SUCCESS (camera tracks released!) ──────────────
  return (
    <div className="min-h-screen safe-top safe-bottom px-5 flex flex-col items-center justify-center text-center bg-[#09132B] gap-4">
      <div className="w-16 h-16 rounded-full bg-[#22C55E]/20 flex items-center justify-center">
        <CheckCircle2 className="w-9 h-9 text-[#22C55E]" />
      </div>
      <h1 className="text-[26px] font-bold">
        {session?.role === 'organizer' ? 'Map Approved' : 'Draft Sent'}
      </h1>
      <p className="text-[14px] text-white/75 max-w-[340px]">
        {Object.keys(editableParticipants).length} phone positions mapped
        {approvedVersion ? ` (v${approvedVersion})` : ''}. Camera has been released to save battery.
      </p>
      {session?.role === 'camera-session' ? <p>Approve the map on the controller. To scan again, pair with a new QR.</p> :
      <div className="flex flex-col gap-2.5 w-full max-w-[280px] pt-2">
        <button
          type="button"
          onClick={() => { void startCamera(facing, targetRes); setScanning(true); setScreen('scan'); }}
          className="w-full min-h-[48px] rounded-xl bg-white/12 font-semibold cursor-pointer"
        >
          Rescan Room
        </button>
        <button
          type="button"
          onClick={handleExitAll}
          className="w-full min-h-[48px] rounded-xl bg-[#FF6848] font-bold text-white cursor-pointer"
        >
          Done · Return
        </button>
      </div>}
    </div>
  );
}
