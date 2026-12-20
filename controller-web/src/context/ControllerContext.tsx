import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SAFETY_PROFILE,
  InMemoryMockBackend,
  NEUTRAL_HEX,
  OptiCrowdCoreEngine,
  PROTOCOL_LIMITS,
  PlaybackAuthorityGuard,
  SCHEMA_VERSION,
  computeClockSyncEstimate,
  computePreviewQualityReport,
  encodeCompactCommand,
  evaluateShowManifestAtTime,
  sampleImageForParticipants,
  type ApprovedMapVersion,
  type ArUcoDetection,
  type AuditEntry,
  type CameraObservationBatch,
  type CameraObservationResult,
  type ClockSyncEstimate,
  type CompactControlMessage,
  type CropMode,
  type EventRecord,
  type Native6DoFPoseUpdate,
  type NtpSample,
  type ParticipantRecord,
  type PreviewQualityReport,
  type RgbColor,
  type SafetyProfile,
  type SampledImageResult,
  type ShowManifest,
  type ShowTimelineStep,
  type ZoneDefinition,
} from '../../../Core/src/index.ts';
import assumedFixtures from '../../../assumed-sensor-fixtures.json';

export type ControllerView = 'stage' | 'crowd' | 'looks' | 'event';

export interface WireLogEntry {
  readonly id: string;
  readonly timestampMs: number;
  readonly direction: 'OUT' | 'IN' | 'TEST';
  readonly type: string;
  readonly bytes: number;
  readonly payload: string;
  readonly note: string;
  readonly rejected?: boolean;
}

export interface SimulatedPhoneRuntime {
  readonly participantId: string;
  readonly label: string;
  readonly readyAck: boolean;
  readonly uncertaintyMs: number;
  readonly localExited: boolean;
  readonly offline: boolean;
  readonly lastDecision: string;
}

interface ToastMsg {
  readonly id: number;
  readonly text: string;
  readonly tone: 'default' | 'success' | 'caution' | 'error';
}

const DEFAULT_TIMELINE: ShowTimelineStep[] = [
  {
    id: 'step_wave_1',
    effect: 'WAVE',
    offsetMs: 0,
    durationMs: 12_000,
    transitionInMs: 600,
    palette: ['#1A1014', '#D93B25', '#FF6B52', '#FBBF49'],
    parameters: { speedHz: 0.45, directionDeg: 0, seed: 2027 },
  },
  {
    id: 'step_ripple_2',
    effect: 'RIPPLE',
    offsetMs: 12_000,
    durationMs: 10_000,
    transitionInMs: 500,
    palette: ['#100B11', '#FF6B52', '#FBBF49'],
    parameters: { speedHz: 0.5, originU: 0.5, originV: 0.5, seed: 2027 },
  },
  {
    id: 'step_snow_3',
    effect: 'SNOWFALL',
    offsetMs: 22_000,
    durationMs: 10_000,
    transitionInMs: 500,
    palette: ['#09132B', '#FFFFFF'],
    parameters: { speedHz: 0.35, seed: 2027 },
  },
];

function recomputeOffsets(steps: readonly ShowTimelineStep[]): ShowTimelineStep[] {
  let cursor = 0;
  return steps.map((s) => {
    const out = { ...s, offsetMs: cursor };
    cursor += s.durationMs;
    return out;
  });
}

const INITIAL_ZONE: ZoneDefinition = {
  eventId: 'evt_winter_hacks_2027',
  zoneId: 'ZONE_A',
  markerDictionary: 'DICT_4X4_50',
  T_global_zone: assumedFixtures.zoneAndAnchors.T_global_zone as unknown as ZoneDefinition['T_global_zone'],
  boundsMeters: { minX: -2, maxX: 2, minY: -1, maxY: 2, minZ: -4, maxZ: -1 },
  hysteresis: assumedFixtures.zoneAndAnchors.hysteresis,
  anchors: assumedFixtures.zoneAndAnchors.anchors as unknown as ZoneDefinition['anchors'],
};

const PHONE_LABELS = ['P1 · TL (iOS ARKit)', 'P2 · TR (Android ARCore)', 'P3 · BL (Mid Android)', 'P4 · BR (Fallback)'];

interface ControllerContextValue {
  theme: 'night' | 'day';
  toggleTheme: () => void;
  activeView: ControllerView;
  setActiveView: (v: ControllerView) => void;

  event: EventRecord | null;
  zone: ZoneDefinition;
  participants: readonly ParticipantRecord[];
  approvedMap: ApprovedMapVersion | null;
  lastScanResult: CameraObservationResult | null;
  lastPoseNote: string | null;

  draftTitle: string;
  setDraftTitle: (t: string) => void;
  draftTimeline: readonly ShowTimelineStep[];
  draftSafety: SafetyProfile;
  setDraftSafety: (s: SafetyProfile) => void;
  reducedMotionFallback: { effect: 'SOLID' | 'GRADIENT'; palette: readonly string[] };
  setReducedMotionFallback: (f: { effect: 'SOLID' | 'GRADIENT'; palette: readonly string[] }) => void;
  preSampledImageColors: Readonly<Record<string, RgbColor>>;
  setPreSampledImageColors: (map: Readonly<Record<string, RgbColor>>) => void;
  photoSource: { rgba: Uint8Array; w: number; h: number; previewUrl: string | null } | null;
  photoCropMode: CropMode;
  photoSampled: SampledImageResult | null;
  setUploadedPhoto: (src: { rgba: Uint8Array; w: number; h: number; previewUrl: string | null } | null, cropMode?: CropMode) => void;
  setPhotoCropMode: (mode: CropMode) => void;

  addTimelineStep: (step: Omit<ShowTimelineStep, 'offsetMs'>) => void;
  updateTimelineStep: (id: string, patch: Partial<ShowTimelineStep>) => void;
  removeTimelineStep: (id: string) => void;
  moveTimelineStep: (id: string, dir: -1 | 1) => void;
  replaceDraftFromAi: (title: string, steps: readonly ShowTimelineStep[], safety: SafetyProfile) => void;

  liveManifest: ShowManifest | null;
  previewManifest: ShowManifest;
  qualityReport: PreviewQualityReport;
  phoneRuntimes: readonly SimulatedPhoneRuntime[];
  wireLog: readonly WireLogEntry[];
  auditLog: readonly AuditEntry[];
  ntpSamples: readonly NtpSample[];
  ntpEstimate: ClockSyncEstimate;
  estimatedServerNowMs: number;
  lastCommitMsg: CompactControlMessage | null;

  // Actions
  updateEventDetails: (name: string, venue: string, joinCode: string) => Promise<void>;
  closeEvent: () => Promise<void>;
  reopenDemoEvent: () => Promise<void>;
  addParticipantPhone: () => Promise<void>;
  moveParticipantManually: (participantId: string, u: number, v: number) => Promise<void>;
  runOpticalScan: (mode: 'clean' | 'edge-cases' | 'front-mirror' | 'anchor-shift') => Promise<void>;
  runArPoseSimulation: (scenario: 'flagship-normal' | 'low-light' | 'teleport') => Promise<void>;
  approveMap: () => Promise<void>;
  setDemoCrowdSize: (count: 4 | 12 | 24 | 40) => Promise<void>;
  crowdSize: 4 | 12 | 24 | 40;

  approveCurrentShow: () => Promise<void>;
  prepareLiveShow: () => Promise<void>;
  commitLiveShow: (leadMs: number) => Promise<void>;
  renewLiveLease: () => Promise<void>;
  emergencyStop: (force?: boolean) => Promise<void>;
  replayStaleCommitTest: () => void;
  togglePhoneOffline: (participantId: string) => void;
  togglePhoneLocalExit: (participantId: string) => void;
  evaluatePhoneLiveColor: (participantId: string, u: number, v: number) => { hex: string; reason: string };

  goLiveNow: (
    leadMs?: number,
    override?: { title: string; timeline: readonly ShowTimelineStep[]; safety?: SafetyProfile },
  ) => Promise<void>;
  selectQuickLook: (
    effect: ShowTimelineStep['effect'],
    label: string,
    palette: readonly string[],
    speedHz?: number,
    extraParams?: ShowTimelineStep['parameters'],
  ) => void;
  previewOverride: boolean;
  hasUnsavedMapChanges: boolean;
  qrModalOpen: boolean;
  setQrModalOpen: (open: boolean) => void;
  toastMsg: ToastMsg | null;
  pushToast: (text: string, tone?: ToastMsg['tone']) => void;
}

const ControllerContext = createContext<ControllerContextValue | null>(null);

export const ControllerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<'night' | 'day'>('night');
  const [activeView, setActiveView] = useState<ControllerView>('stage');
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [crowdSize, setCrowdSize] = useState<4 | 12 | 24 | 40>(24);
  const [toastMsg, setToastMsg] = useState<ToastMsg | null>(null);

  const backendRef = useRef<InMemoryMockBackend>(new InMemoryMockBackend());
  const engineRef = useRef<OptiCrowdCoreEngine>(new OptiCrowdCoreEngine(backendRef.current));
  const guardsRef = useRef<Map<string, PlaybackAuthorityGuard>>(new Map());
  const monoOriginRef = useRef<number>(performance.now());
  const serverOriginRef = useRef<number>(Date.now());
  const camSeqRef = useRef<number>(0);

  const [event, setEvent] = useState<EventRecord | null>(null);
  const [participants, setParticipants] = useState<readonly ParticipantRecord[]>([]);
  const [approvedMap, setApprovedMap] = useState<ApprovedMapVersion | null>(null);
  const [lastScanResult, setLastScanResult] = useState<CameraObservationResult | null>(null);
  const [lastPoseNote, setLastPoseNote] = useState<string | null>(null);

  const [draftTitle, setDraftTitle] = useState<string>('Solstice Wave Sequence');
  const [draftTimeline, setDraftTimeline] = useState<readonly ShowTimelineStep[]>(() => recomputeOffsets(DEFAULT_TIMELINE));
  const [draftSafety, setDraftSafety] = useState<SafetyProfile>({ ...DEFAULT_SAFETY_PROFILE });
  const [reducedMotionFallback, setReducedMotionFallback] = useState<{
    effect: 'SOLID' | 'GRADIENT';
    palette: readonly string[];
  }>({ effect: 'SOLID', palette: ['#D93B25'] });
  const [preSampledImageColors, setPreSampledImageColors] = useState<Readonly<Record<string, RgbColor>>>({});
  const [photoSource, setPhotoSource] = useState<{ rgba: Uint8Array; w: number; h: number; previewUrl: string | null } | null>(null);
  const [photoCropMode, setPhotoCropModeState] = useState<CropMode>('contain');
  const [photoSampled, setPhotoSampled] = useState<SampledImageResult | null>(null);
  const photoUrlRef = useRef<string | null>(null);

  const [liveManifest, setLiveManifest] = useState<ShowManifest | null>(null);
  const [phoneRuntimes, setPhoneRuntimes] = useState<readonly SimulatedPhoneRuntime[]>([]);
  const [wireLog, setWireLog] = useState<readonly WireLogEntry[]>([]);
  const [auditLog, setAuditLog] = useState<readonly AuditEntry[]>([]);
  const [lastCommitMsg, setLastCommitMsg] = useState<CompactControlMessage | null>(null);
  const [previewOverride, setPreviewOverride] = useState(false);
  const [hasUnsavedMapChanges, setHasUnsavedMapChanges] = useState(false);
  const liveManifestRef = useRef<ShowManifest | null>(null);
  liveManifestRef.current = liveManifest;
  const [nowMono, setNowMono] = useState<number>(() => performance.now());

  const ntpSamples = assumedFixtures.clockSyncDiagnostics.samples as unknown as readonly NtpSample[];
  const ntpEstimate = useMemo(() => computeClockSyncEstimate(ntpSamples), [ntpSamples]);

  const estimatedServerNowMs = serverOriginRef.current + (nowMono - monoOriginRef.current);

  const pushToast = useCallback((text: string, tone: ToastMsg['tone'] = 'default') => {
    const id = Date.now() + Math.random();
    setToastMsg({ id, text, tone });
    window.setTimeout(() => {
      setToastMsg((prev) => (prev?.id === id ? null : prev));
    }, 3400);
  }, []);

  const appendWire = useCallback(
    (direction: WireLogEntry['direction'], msg: CompactControlMessage | object, type: string, note: string, rejected = false) => {
      const payload = typeof msg === 'object' && 't' in msg
        ? encodeCompactCommand(msg as CompactControlMessage)
        : JSON.stringify(msg);
      const entry: WireLogEntry = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestampMs: Date.now(),
        direction,
        type,
        bytes: new TextEncoder().encode(payload).length,
        payload,
        note,
        rejected,
      };
      setWireLog((prev) => [entry, ...prev].slice(0, 40));
    },
    [],
  );

  const refreshState = useCallback(async (eventId = 'evt_winter_hacks_2027') => {
    const ev = await backendRef.current.getEvent(eventId);
    const list = await backendRef.current.listParticipants(eventId);
    const audit = await backendRef.current.getAuditLog(eventId);
    setEvent(ev);
    setParticipants([...list]);
    setAuditLog([...audit].reverse());
    if (ev && ev.activeMapVersion > 0) {
      const m = await backendRef.current.getApprovedMap(eventId, ev.activeMapVersion);
      setApprovedMap(m);
    }
  }, []);

  // Theme attribute sync
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', theme === 'night' ? '#100B11' : '#FAF6F2');
  }, [theme]);

  // Live 24fps monotonic clock tick
  useEffect(() => {
    const id = window.setInterval(() => setNowMono(performance.now()), 42);
    return () => window.clearInterval(id);
  }, []);

  const buildCrowdCoords = useCallback((count: 4 | 12 | 24 | 40): { u: number; v: number; optical: boolean }[] => {
    if (count === 4) {
      const clean = assumedFixtures.opticalDetections_viewNormalized.clean4PhoneDetections;
      return clean.map((d) => ({ u: d.u, v: d.v, optical: true }));
    }
    const cols = count === 12 ? 4 : count === 24 ? 6 : 8;
    const rows = count / cols;
    const pts: { u: number; v: number; optical: boolean }[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Subtle deterministic organic jitter so it feels like a real standing crowd
        const jx = ((((r * 17 + c * 31) % 11) - 5) / 5) * 0.014;
        const jy = ((((r * 29 + c * 13) % 11) - 5) / 5) * 0.018;
        const u = Math.max(0.08, Math.min(0.92, 0.1 + ((c + 0.5) / cols) * 0.8 + jx));
        const v = Math.max(0.18, Math.min(0.88, 0.2 + ((r + 0.5) / rows) * 0.66 + jy));
        pts.push({ u, v, optical: true });
      }
    }
    return pts;
  }, []);

  const populateCrowd = useCallback(async (count: 4 | 12 | 24 | 40, silent = false) => {
    const freshBackend = new InMemoryMockBackend();
    const freshEngine = new OptiCrowdCoreEngine(freshBackend);
    backendRef.current = freshBackend;
    engineRef.current = freshEngine;
    guardsRef.current.clear();

    const t0 = Date.now();
    freshEngine.registerZone(INITIAL_ZONE);
    await freshEngine.createAndOpenEvent('evt_winter_hacks_2027', 'AWS Winter Hacks 2027', 'Main Hall · Block A', '2027', t0, 'prajwal');

    const coords = buildCrowdCoords(count);
    const runtimes: SimulatedPhoneRuntime[] = [];
    for (let i = 0; i < coords.length; i++) {
      const pid = count === 4 && i < 4
        ? ['p_uuid_01a9f2', 'p_uuid_02b8e4', 'p_uuid_03c7d6', 'p_uuid_04d6c8'][i]!
        : `p_crowd_${String(i + 1).padStart(2, '0')}`;
      const pt = coords[i]!;
      await freshEngine.joinParticipant('evt_winter_hacks_2027', 'ZONE_A', pid, t0, `conn_ws_${i + 1}`);
      await freshEngine.setManualParticipantPosition('evt_winter_hacks_2027', pid, pt.u, pt.v, t0);
      guardsRef.current.set(pid, new PlaybackAuthorityGuard());
      runtimes.push({
        participantId: pid,
        label: count === 4 ? (PHONE_LABELS[i] ?? `Phone ${i + 1}`) : `Phone ${i + 1}`,
        readyAck: false,
        uncertaintyMs: 12 + (i % 5),
        localExited: false,
        offline: false,
        lastDecision: 'READY',
      });
    }
    setPhoneRuntimes(runtimes);
    setLiveManifest(null);
    setPreviewOverride(false);
    setHasUnsavedMapChanges(false);
    setPreSampledImageColors({});
    setPhotoSampled(null);
    setLastPoseNote(null);
    setCrowdSize(count);

    // Keep assumed 4-phone clean scan diagnostics populated
    camSeqRef.current = 1;
    const clean = assumedFixtures.opticalDetections_viewNormalized.clean4PhoneDetections as unknown as ArUcoDetection[];
    const scanBatch: CameraObservationBatch = {
      schemaVersion: SCHEMA_VERSION,
      idempotencyKey: `init_scan_${count}_${t0}`,
      eventId: 'evt_winter_hacks_2027',
      zoneId: 'ZONE_A',
      cameraSessionId: 'cam_sess_baseline_01',
      seq: 1,
      capturedAtMs: t0,
      frame: 'view-normalized',
      captureMode: 'SNAPSHOT',
      cameraMeta: {
        widthPx: 1920,
        heightPx: 1080,
        facing: 'rear',
        deviceOrientationDeg: 0,
        focusLocked: true,
        exposureLocked: true,
        calibrationReprojErrPx: 0.28,
      },
      anchors: assumedFixtures.zoneAndAnchors.anchors.map((a) => ({
        anchorId: a.anchorId,
        u: a.baselineDetection.u,
        v: a.baselineDetection.v,
        corners: a.baselineDetection.corners as unknown as CameraObservationBatch['anchors'][number]['corners'],
        confidence: 'normal' as const,
      })),
      detections: clean.map((d, i) => ({ ...d, markerId: 4 + i })),
    };
    const scanRes = await freshEngine.ingestCameraObservationBatch(scanBatch, t0);
    setLastScanResult(scanRes);

    // Restore optical tag on seeded points so map colors look realistic (hoisted single list query)
    if (count > 4) {
      const list = await freshBackend.listParticipants('evt_winter_hacks_2027');
      const byId = new Map(list.map((p) => [p.participantId, p]));
      for (let i = 0; i < coords.length; i++) {
        const pid = `p_crowd_${String(i + 1).padStart(2, '0')}`;
        const cur = byId.get(pid);
        if (cur && i % 6 !== 5) {
          await freshBackend.saveParticipant({ ...cur, mappingSource: 'OPTICAL_PHONE_CAMERA' });
        }
      }
    }

    await freshEngine.approveMapVersion('evt_winter_hacks_2027', 'ZONE_A', 'prajwal', t0);
    await refreshState('evt_winter_hacks_2027');
    if (!silent) pushToast(`Crowd updated to ${count} phones`, 'success');
  }, [buildCrowdCoords, refreshState, pushToast]);

  const setDemoCrowdSize = useCallback(async (count: 4 | 12 | 24 | 40) => {
    await populateCrowd(count, false);
  }, [populateCrowd]);

  // Bootstrap rich 24-phone crowd preview on first load (switchable down to 4 phones anytime)
  useEffect(() => {
    populateCrowd(24, true).catch(() => {});
  }, [populateCrowd]);

  const totalDraftDurationMs = useMemo(
    () => draftTimeline.reduce((acc, s) => acc + s.durationMs, 0),
    [draftTimeline],
  );

  const previewManifest = useMemo<ShowManifest>(
    () => {
      const safeDuration = Math.max(1000, totalDraftDurationMs);
      const loopedElapsed = ((estimatedServerNowMs - serverOriginRef.current) % safeDuration + safeDuration) % safeDuration;
      return {
        schemaVersion: SCHEMA_VERSION,
        eventId: event?.eventId ?? 'evt_winter_hacks_2027',
        showVersion: (event?.activeShowVersion ?? 0) + 1,
        mapVersion: approvedMap?.mapVersion ?? 1,
        title: draftTitle,
        status: 'COMMITTED',
        authorityEpoch: event?.authorityEpoch ?? 1,
        startAtMs: estimatedServerNowMs - loopedElapsed,
        durationMs: safeDuration,
        leaseUntilMs: estimatedServerNowMs + 999_999_999,
        assetHashes: {},
        timeline: draftTimeline,
        safetyProfile: draftSafety,
        reducedMotionFallback,
        requiresHumanApproval: false,
      };
    },
    [event, approvedMap, draftTitle, draftTimeline, draftSafety, reducedMotionFallback, totalDraftDurationMs, estimatedServerNowMs],
  );

  const qualityReport = useMemo(() => {
    const primary = draftTimeline[0]?.effect ?? 'WAVE';
    return computePreviewQualityReport(approvedMap?.participants ?? {}, primary);
  }, [approvedMap, draftTimeline]);

  // Actions
  const updateEventDetails = useCallback(async (name: string, venue: string, joinCode: string) => {
    if (!event) return;
    await backendRef.current.saveEvent({ ...event, name, venue, joinCode });
    await backendRef.current.appendAudit({
      eventId: event.eventId,
      timestampMs: Date.now(),
      actor: 'prajwal',
      action: 'EVENT_UPDATED',
      detail: `Updated event details (${name}, code=${joinCode})`,
    });
    await refreshState(event.eventId);
    pushToast('Event details saved', 'success');
  }, [event, refreshState, pushToast]);

  const closeEvent = useCallback(async () => {
    if (!event) return;
    await backendRef.current.saveEvent({ ...event, status: 'CLOSED' });
    await backendRef.current.appendAudit({
      eventId: event.eventId,
      timestampMs: Date.now(),
      actor: 'prajwal',
      action: 'EVENT_CLOSED',
      detail: 'Event transitioned to CLOSED',
    });
    await refreshState(event.eventId);
    pushToast('Event closed', 'caution');
  }, [event, refreshState, pushToast]);

  const reopenDemoEvent = useCallback(async () => {
    if (!event) return;
    await backendRef.current.saveEvent({ ...event, status: 'OPEN' });
    await backendRef.current.appendAudit({
      eventId: event.eventId,
      timestampMs: Date.now(),
      actor: 'prajwal',
      action: 'EVENT_REOPENED',
      detail: 'Event reopened for guests',
    });
    await refreshState(event.eventId);
    pushToast('Event reopened for guests', 'success');
  }, [event, refreshState, pushToast]);

  const addParticipantPhone = useCallback(async () => {
    if (!event) return;
    if (event.status !== 'OPEN') {
      pushToast('Event is closed — reopen it in the Event tab first', 'caution');
      return;
    }
    const idx = participants.length + 1;
    const pid = `p_sim_${String(idx).padStart(2, '0')}_${Math.random().toString(36).slice(2, 5)}`;
    const now = Date.now();
    // Pick the emptiest open position farthest from existing phones (never spawns on top of another!)
    let bestU = 0.5;
    let bestV = 0.5;
    let bestDist = -1;
    for (let gy = 0; gy < 7; gy++) {
      const cu = 0.08;
      const cv = 0.2 + (gy / 6) * 0.68;
      for (let gx = 0; gx < 9; gx++) {
        const u = cu + (gx / 8) * 0.84;
        const v = cv;
        let minD = Infinity;
        for (const existing of participants) {
          if (!existing.viewPos) continue;
          const d = Math.hypot(existing.viewPos[0] - u, existing.viewPos[1] - v);
          if (d < minD) minD = d;
        }
        if (minD > bestDist) {
          bestDist = minD;
          bestU = u;
          bestV = v;
        }
      }
    }
    try {
      const { markerId } = await engineRef.current.joinParticipant(event.eventId, 'ZONE_A', pid, now, `conn_ws_${idx}`);
      await engineRef.current.setManualParticipantPosition(event.eventId, pid, bestU, bestV, now);
      guardsRef.current.set(pid, new PlaybackAuthorityGuard());
      setPhoneRuntimes((prev) => [
        ...prev,
        {
          participantId: pid,
          label: `P${idx} (Manual #${markerId})`,
          readyAck: false,
          uncertaintyMs: 14,
          localExited: false,
          offline: false,
          lastDecision: 'JOINED',
        },
      ]);
      setHasUnsavedMapChanges(true);
      await refreshState(event.eventId);
      pushToast(`Added Phone ${idx} — tap Save Layout to apply`, 'success');
    } catch (e) {
      pushToast((e as Error).message, 'error');
    }
  }, [event, participants, refreshState, pushToast]);

  const moveParticipantManually = useCallback(async (participantId: string, u: number, v: number) => {
    if (!event) return;
    await engineRef.current.setManualParticipantPosition(
      event.eventId,
      participantId,
      Math.max(0.03, Math.min(0.97, u)),
      Math.max(0.03, Math.min(0.97, v)),
      Date.now(),
    );
    setHasUnsavedMapChanges(true);
    await refreshState(event.eventId);
  }, [event, refreshState]);

  const runOpticalScan = useCallback(async (mode: 'clean' | 'edge-cases' | 'front-mirror' | 'anchor-shift') => {
    if (!event) return;
    const now = Date.now();
    camSeqRef.current += 1;
    const clean = assumedFixtures.opticalDetections_viewNormalized.clean4PhoneDetections as unknown as ArUcoDetection[];
    const edgeBad = assumedFixtures.opticalDetections_viewNormalized.edgeCaseRejectedDetections as unknown as ArUcoDetection[];
    const detections =
      mode === 'edge-cases'
        ? [...clean.map((d, i) => ({ ...d, markerId: 4 + i })), ...edgeBad]
        : clean.map((d, i) => ({ ...d, markerId: 4 + i }));

    const baseAnchors = assumedFixtures.zoneAndAnchors.anchors.map((a) => ({
      anchorId: a.anchorId,
      u: mode === 'anchor-shift' && a.anchorId === 'ANCHOR_STAGE_LEFT' ? a.baselineDetection.u + 0.08 : a.baselineDetection.u,
      v: a.baselineDetection.v,
      corners: a.baselineDetection.corners as unknown as CameraObservationBatch['anchors'][number]['corners'],
      confidence: 'normal' as const,
    }));

    const batch: CameraObservationBatch = {
      schemaVersion: SCHEMA_VERSION,
      idempotencyKey: `scan_${mode}_${now}`,
      eventId: event.eventId,
      zoneId: 'ZONE_A',
      cameraSessionId: 'cam_sess_baseline_01',
      seq: camSeqRef.current,
      capturedAtMs: now,
      frame: 'view-normalized',
      captureMode: 'SNAPSHOT',
      cameraMeta: {
        widthPx: 1920,
        heightPx: 1080,
        facing: mode === 'front-mirror' ? 'front' : 'rear',
        deviceOrientationDeg: 0,
        focusLocked: true,
        exposureLocked: mode !== 'edge-cases',
        calibrationReprojErrPx: mode === 'edge-cases' ? 0.68 : 0.28,
      },
      anchors: baseAnchors,
      detections,
    };

    const res = await engineRef.current.ingestCameraObservationBatch(batch, now, mode === 'front-mirror');
    setLastScanResult(res);
    await refreshState(event.eventId);

    if (mode === 'clean') pushToast(`Scan accepted ${res.accepted.length} markers`, 'success');
    else if (mode === 'edge-cases') pushToast(`Accepted ${res.accepted.length}, rejected ${res.rejected.length} bad marker(s)`, 'caution');
    else if (mode === 'front-mirror') pushToast('Front camera mirrored u -> (1 - u) automatically', 'caution');
    else pushToast('Camera anchor shift detected — recalibrate!', 'error');
  }, [event, refreshState, pushToast]);

  const runArPoseSimulation = useCallback(async (scenario: 'flagship-normal' | 'low-light' | 'teleport') => {
    if (!event) return;
    const now = Date.now();
    const poses = assumedFixtures.native6DoFPoses_globalMeters as unknown as Native6DoFPoseUpdate[];

    if (scenario === 'flagship-normal') {
      const p0 = { ...poses[0]!, seq: Math.floor(now / 100), observedAtMs: now };
      const r0 = await engineRef.current.ingestNativePoseUpdate(event.eventId, p0, now);
      setLastPoseNote(`iOS ARKit (LiDAR) accepted=${r0.accepted} · reasons=${r0.reasons.join(', ') || 'NONE'}`);
      pushToast('ARCore/ARKit normal pose validated in global-meters', 'success');
    } else if (scenario === 'low-light') {
      const p2 = { ...poses[2]!, seq: Math.floor(now / 100), observedAtMs: now };
      const r2 = await engineRef.current.ingestNativePoseUpdate(event.eventId, p2, now);
      setLastPoseNote(`Mid-range Android rejected=${!r2.accepted} · reanchor=${r2.needsReanchor} · ${r2.reasons.join(', ')}`);
      pushToast('Low-light AR pose rejected -> RESYNC_REQUIRED', 'caution');
    } else {
      const bad: Native6DoFPoseUpdate = {
        ...poses[0]!,
        seq: Math.floor(now / 100),
        observedAtMs: now,
        p_local: { x: 9.5, y: 0.35, z: 0 },
        position: undefined,
      };
      const rt = await engineRef.current.ingestNativePoseUpdate(event.eventId, bad, now);
      setLastPoseNote(`Teleport jump rejected=${!rt.accepted} · reasons=${rt.reasons.join(', ')}`);
      pushToast('Implausible teleport jump (>2.5 m/s) blocked', 'error');
    }
    await refreshState(event.eventId);
  }, [event, refreshState, pushToast]);

  const approveMap = useCallback(async () => {
    if (!event) return;
    const approved = await engineRef.current.approveMapVersion(event.eventId, 'ZONE_A', 'prajwal', Date.now());
    setHasUnsavedMapChanges(false);
    await refreshState(event.eventId);
    pushToast(`Layout saved (${approved.participantCount} phones)`, 'success');
  }, [event, refreshState, pushToast]);

  // Timeline CRUD
  const addTimelineStep = useCallback((step: Omit<ShowTimelineStep, 'offsetMs'>) => {
    setDraftTimeline((prev) => recomputeOffsets([...prev, { ...step, offsetMs: 0 }]));
    pushToast(`Added ${step.effect} step to timeline`, 'success');
  }, [pushToast]);

  const updateTimelineStep = useCallback((id: string, patch: Partial<ShowTimelineStep>) => {
    setDraftTimeline((prev) => recomputeOffsets(prev.map((s) => (s.id === id ? { ...s, ...patch } : s))));
  }, []);

  const removeTimelineStep = useCallback((id: string) => {
    setDraftTimeline((prev) => recomputeOffsets(prev.filter((s) => s.id !== id)));
  }, []);

  const moveTimelineStep = useCallback((id: string, dir: -1 | 1) => {
    setDraftTimeline((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      const target = idx + dir;
      if (idx === -1 || target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item!);
      return recomputeOffsets(copy);
    });
  }, []);

  const replaceDraftFromAi = useCallback((title: string, steps: readonly ShowTimelineStep[], safety: SafetyProfile) => {
    setDraftTitle(title);
    setDraftTimeline(recomputeOffsets(steps));
    setDraftSafety(safety);
    pushToast('Show plan ready — tap Play This Show Live', 'success');
  }, [pushToast]);

  // Show Control 3-Step Safety Gate
  const approveCurrentShow = useCallback(async () => {
    if (!event || !approvedMap) return;
    if (draftTimeline.length === 0) {
      pushToast('Add at least 1 cue step before approving', 'error');
      return;
    }
    const now = Date.now();
    const showVersion = event.activeShowVersion + 1;
    const draft: ShowManifest = {
      schemaVersion: SCHEMA_VERSION,
      eventId: event.eventId,
      showVersion,
      mapVersion: approvedMap.mapVersion,
      title: draftTitle,
      status: 'DRAFT',
      authorityEpoch: event.authorityEpoch,
      startAtMs: 0,
      durationMs: totalDraftDurationMs,
      leaseUntilMs: 0,
      assetHashes: {},
      timeline: draftTimeline,
      safetyProfile: draftSafety,
      reducedMotionFallback,
      requiresHumanApproval: true,
    };
    await backendRef.current.saveShowManifest(draft);
    const approved = await engineRef.current.approveShowManifest(event.eventId, showVersion, 'prajwal', now);
    setLiveManifest(approved);
    await refreshState(event.eventId);
    pushToast(`Approved Show v${showVersion} (hash ${approved.manifestHash?.slice(0, 8)})`, 'success');
  }, [event, approvedMap, draftTitle, draftTimeline, draftSafety, reducedMotionFallback, totalDraftDurationMs, refreshState, pushToast]);

  const prepareLiveShow = useCallback(async () => {
    if (!event || !liveManifest) {
      pushToast('Step 1 first: Approve a show manifest', 'caution');
      return;
    }
    const now = Date.now();
    const monoNow = performance.now();
    const estNow = serverOriginRef.current + (monoNow - monoOriginRef.current);
    const msg = await engineRef.current.prepareShow(event.eventId, liveManifest.showVersion, now, PROTOCOL_LIMITS.maxLeaseDurationMs);
    const syncedMsg = { ...msg, l: estNow + PROTOCOL_LIMITS.maxLeaseDurationMs };
    const updated = await backendRef.current.getShowManifest(event.eventId, liveManifest.showVersion);
    if (updated) setLiveManifest({ ...updated, leaseUntilMs: syncedMsg.l });

    appendWire('OUT', syncedMsg, 'PREPARE', 'Compact manifest stage command');

    setPhoneRuntimes((prev) =>
      prev.map((rt) => {
        if (rt.offline) return { ...rt, readyAck: false, lastDecision: 'OFFLINE (NO ACK)' };
        const guard = guardsRef.current.get(rt.participantId) ?? new PlaybackAuthorityGuard();
        guardsRef.current.set(rt.participantId, guard);
        guard.clearLocalExitForRejoin();
        const decision = guard.applyCommand(syncedMsg, estNow);
        if (decision.accepted) {
          appendWire(
            'IN',
            { t: 'READY_ACK', v: 1, e: syncedMsg.e, s: syncedMsg.s, m: syncedMsg.m, p: rt.participantId, um: rt.uncertaintyMs, ok: 1 },
            'READY_ACK',
            `${rt.label} ready`,
          );
        }
        return { ...rt, localExited: false, readyAck: decision.accepted, lastDecision: decision.reason };
      }),
    );

    await refreshState(event.eventId);
    pushToast(`PREPARE sent (${encodeCompactCommand(syncedMsg).length} B)`, 'success');
  }, [event, liveManifest, appendWire, refreshState, pushToast]);

  const commitLiveShow = useCallback(async (leadMs: number) => {
    if (!event || !liveManifest) return;
    const monoNow = performance.now();
    const estNow = serverOriginRef.current + (monoNow - monoOriginRef.current);
    const msg = await engineRef.current.commitShow(event.eventId, liveManifest.showVersion, Date.now(), leadMs, PROTOCOL_LIMITS.maxLeaseDurationMs);
    const syncedMsg = { ...msg, ts: estNow + leadMs, l: estNow + leadMs + PROTOCOL_LIMITS.maxLeaseDurationMs };
    setLastCommitMsg(syncedMsg);
    const updated = await backendRef.current.getShowManifest(event.eventId, liveManifest.showVersion);
    if (updated) setLiveManifest({ ...updated, startAtMs: syncedMsg.ts, leaseUntilMs: syncedMsg.l });

    appendWire('OUT', syncedMsg, 'COMMIT', `Scheduled start +${(leadMs / 1000).toFixed(1)}s`);

    setPhoneRuntimes((prev) =>
      prev.map((rt) => {
        if (rt.offline) return { ...rt, lastDecision: 'MISSED COMMIT (OFFLINE)' };
        const guard = guardsRef.current.get(rt.participantId);
        if (!guard) return rt;
        const d = guard.applyCommand(syncedMsg, estNow);
        return { ...rt, lastDecision: d.reason };
      }),
    );
    setNowMono(monoNow);
    await refreshState(event.eventId);
    pushToast(`LIVE COMMIT fired (+${leadMs / 1000}s lead, ${encodeCompactCommand(syncedMsg).length} B)`, 'success');
  }, [event, liveManifest, appendWire, refreshState, pushToast]);

  const renewLiveLease = useCallback(async () => {
    if (!event || !liveManifest || liveManifest.status !== 'COMMITTED') return;
    const monoNow = performance.now();
    const estNow = serverOriginRef.current + (monoNow - monoOriginRef.current);
    const nextLease = estNow + PROTOCOL_LIMITS.maxLeaseDurationMs;
    const renewMsg: CompactControlMessage = {
      t: 'RENEW',
      v: 1,
      e: liveManifest.authorityEpoch,
      s: liveManifest.showVersion,
      l: nextLease,
    };
    setLiveManifest({ ...liveManifest, leaseUntilMs: nextLease });
    appendWire('OUT', renewMsg, 'RENEW', 'Extended bounded 30s playback lease');
    setPhoneRuntimes((prev) =>
      prev.map((rt) => {
        if (rt.offline) return rt;
        const g = guardsRef.current.get(rt.participantId);
        const d = g?.applyCommand(renewMsg, estNow);
        return { ...rt, lastDecision: d?.reason ?? rt.lastDecision };
      }),
    );
    pushToast('Playback lease renewed (+30s)', 'success');
  }, [event, liveManifest, appendWire, pushToast]);

  // Automatically re-sample uploaded photo whenever approvedMap layout or Fit/Fill mode changes
  useEffect(() => {
    if (!photoSource || !approvedMap) return;
    const res = sampleImageForParticipants(photoSource.rgba, photoSource.w, photoSource.h, approvedMap.participants, {
      cropMode: photoCropMode,
      footprintRadiusPx: 1,
      maxBrightness: 0.9,
    });
    setPhotoSampled(res);
    const map: Record<string, RgbColor> = {};
    for (const a of res.assignments) map[a.participantId] = a.color;
    setPreSampledImageColors(map);
  }, [photoSource, photoCropMode, approvedMap]);

  useEffect(() => {
    return () => {
      if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
    };
  }, []);

  const setUploadedPhoto = useCallback(
    (src: { rgba: Uint8Array; w: number; h: number; previewUrl: string | null } | null, cropMode?: CropMode) => {
      if (photoUrlRef.current && photoUrlRef.current !== src?.previewUrl) {
        URL.revokeObjectURL(photoUrlRef.current);
      }
      photoUrlRef.current = src?.previewUrl ?? null;
      if (cropMode) setPhotoCropModeState(cropMode);
      setPhotoSource(src);
      if (!src) {
        setPhotoSampled(null);
        setPreSampledImageColors({});
      }
    },
    [],
  );

  const setPhotoCropMode = useCallback((mode: CropMode) => {
    setPhotoCropModeState(mode);
  }, []);

  const emergencyStop = useCallback(async (force = false) => {
    if (!event) return;
    const cur = liveManifestRef.current;
    const monoNow = performance.now();
    const estNow = serverOriginRef.current + (monoNow - monoOriginRef.current);
    const currentlyActive =
      cur !== null &&
      (cur.status === 'PREPARED' ||
        (cur.status === 'COMMITTED' && estNow <= cur.leaseUntilMs && estNow < cur.startAtMs + cur.durationMs));

    if (!currentlyActive && !force) {
      pushToast('Show is already stopped', 'default');
      return;
    }

    const stopMsg = await engineRef.current.stopShow(event.eventId, Date.now(), 'prajwal');
    appendWire('OUT', stopMsg, 'STOP', `Show stopped — epoch bumped to ${stopMsg.e}`);
    setLiveManifest((prev) => (prev ? { ...prev, status: 'STOPPED', authorityEpoch: stopMsg.e } : null));
    setPreviewOverride(false);

    setPhoneRuntimes((prev) =>
      prev.map((rt) => {
        if (rt.offline) return { ...rt, readyAck: false, lastDecision: 'OFFLINE (LEASE WILL EXPIRE)' };
        const g = guardsRef.current.get(rt.participantId);
        g?.applyCommand(stopMsg, estNow);
        return { ...rt, readyAck: false, lastDecision: 'AUTHORITATIVE_STOP' };
      }),
    );
    await refreshState(event.eventId);
    pushToast('Show stopped', 'error');
  }, [event, appendWire, refreshState, pushToast]);

  const replayStaleCommitTest = useCallback(() => {
    if (!lastCommitMsg) {
      pushToast('Fire at least one COMMIT first to test replay', 'caution');
      return;
    }
    const estNow = serverOriginRef.current + (performance.now() - monoOriginRef.current);
    const firstPhone = phoneRuntimes.find((r) => !r.offline);
    const g = firstPhone ? guardsRef.current.get(firstPhone.participantId) : undefined;
    if (!g) {
      pushToast('Bring at least one phone online to run the replay test', 'caution');
      return;
    }
    const res = g.applyCommand(lastCommitMsg, estNow);
    appendWire(
      'TEST',
      lastCommitMsg,
      'REPLAY_COMMIT',
      `${res.accepted ? 'ACCEPTED' : 'BLOCKED'}: ${res.reason}`,
      !res.accepted,
    );
    pushToast(
      res.accepted ? `Test note: ${res.reason} (press STOP first!)` : `Replay BLOCKED (${res.reason})`,
      res.accepted ? 'caution' : 'success',
    );
  }, [lastCommitMsg, phoneRuntimes, appendWire, pushToast]);

  const togglePhoneOffline = useCallback((participantId: string) => {
    setPhoneRuntimes((prev) =>
      prev.map((rt) => (rt.participantId === participantId ? { ...rt, offline: !rt.offline } : rt)),
    );
  }, []);

  const togglePhoneLocalExit = useCallback((participantId: string) => {
    const g = guardsRef.current.get(participantId);
    setPhoneRuntimes((prev) =>
      prev.map((rt) => {
        if (rt.participantId !== participantId) return rt;
        const nextExited = !rt.localExited;
        if (nextExited) g?.triggerLocalExit();
        else g?.clearLocalExitForRejoin();
        return {
          ...rt,
          localExited: nextExited,
          lastDecision: nextExited ? 'LOCAL_EXIT_ACTIVE' : 'REJOIN_READY',
        };
      }),
    );
  }, []);

  const selectQuickLook = useCallback(
    (
      effect: ShowTimelineStep['effect'],
      label: string,
      palette: readonly string[],
      speedHz = 0.45,
      extraParams?: ShowTimelineStep['parameters'],
    ) => {
      setDraftTitle(label);
      setDraftTimeline([
        {
          id: `look_${effect.toLowerCase()}_${Date.now().toString(36)}`,
          effect,
          offsetMs: 0,
          durationMs: 300_000, // plays continuously for 5 min until stopped or changed
          transitionInMs: 600,
          palette,
          parameters: {
            speedHz,
            directionDeg: 0,
            originU: 0.5,
            originV: 0.5,
            seed: 2027,
            text: '2027',
            countdownFrom: 5,
            ...extraParams,
          },
        },
      ]);
      // Reset preview origin & show preview immediately even if another show is live
      serverOriginRef.current = estimatedServerNowMs;
      setPreviewOverride(true);
      setLiveManifest((prev) => (prev && prev.status === 'STOPPED' ? null : prev));
      pushToast(`Previewing "${label}"`, 'success');
    },
    [estimatedServerNowMs, pushToast],
  );

  const goLiveNow = useCallback(
    async (
      leadMs = 2000,
      override?: { title: string; timeline: readonly ShowTimelineStep[]; safety?: SafetyProfile },
    ) => {
      if (!event || !approvedMap) return;
      if (event.status !== 'OPEN') {
        pushToast('Event is closed — reopen it in the Event tab first', 'caution');
        return;
      }
      const targetTitle = override?.title ?? draftTitle;
      const targetTimeline = override ? recomputeOffsets(override.timeline) : draftTimeline;
      const targetSafety = override?.safety ?? draftSafety;
      const targetDuration = targetTimeline.reduce((acc, s) => acc + s.durationMs, 0);

      if (targetTimeline.length === 0) {
        pushToast('Pick a look first before going live', 'caution');
        return;
      }

      if (override) {
        setDraftTitle(targetTitle);
        setDraftTimeline(targetTimeline);
        if (override.safety) setDraftSafety(override.safety);
      }

      const now = Date.now();
      const monoNow = performance.now();
      const estNow = serverOriginRef.current + (monoNow - monoOriginRef.current);
      const showVersion = event.activeShowVersion + 1;

      const draft: ShowManifest = {
        schemaVersion: SCHEMA_VERSION,
        eventId: event.eventId,
        showVersion,
        mapVersion: approvedMap.mapVersion,
        title: targetTitle,
        status: 'DRAFT',
        authorityEpoch: event.authorityEpoch,
        startAtMs: 0,
        durationMs: Math.max(1000, targetDuration),
        leaseUntilMs: 0,
        assetHashes: {},
        timeline: targetTimeline,
        safetyProfile: targetSafety,
        reducedMotionFallback,
        requiresHumanApproval: true,
      };
      await backendRef.current.saveShowManifest(draft);
      await engineRef.current.approveShowManifest(event.eventId, showVersion, 'prajwal', now);
      const prepMsg = await engineRef.current.prepareShow(event.eventId, showVersion, now, PROTOCOL_LIMITS.maxLeaseDurationMs);
      const syncedPrep = { ...prepMsg, l: estNow + PROTOCOL_LIMITS.maxLeaseDurationMs };
      appendWire('OUT', syncedPrep, 'PREPARE', 'Staged manifest silently');

      setPhoneRuntimes((prev) =>
        prev.map((rt) => {
          if (rt.offline) return { ...rt, readyAck: false, lastDecision: 'OFFLINE' };
          const guard = guardsRef.current.get(rt.participantId) ?? new PlaybackAuthorityGuard();
          guardsRef.current.set(rt.participantId, guard);
          guard.clearLocalExitForRejoin();
          const d = guard.applyCommand(syncedPrep, estNow);
          return { ...rt, localExited: false, readyAck: d.accepted, lastDecision: d.reason };
        }),
      );

      const commitMsg = await engineRef.current.commitShow(event.eventId, showVersion, Date.now(), leadMs, PROTOCOL_LIMITS.maxLeaseDurationMs);
      const syncedCommit = { ...commitMsg, ts: estNow + leadMs, l: estNow + leadMs + PROTOCOL_LIMITS.maxLeaseDurationMs };
      setLastCommitMsg(syncedCommit);
      appendWire('OUT', syncedCommit, 'COMMIT', `Went live (+${(leadMs / 1000).toFixed(0)}s lead)`);

      const updated = await backendRef.current.getShowManifest(event.eventId, showVersion);
      if (updated) setLiveManifest({ ...updated, startAtMs: syncedCommit.ts, leaseUntilMs: syncedCommit.l });
      setPreviewOverride(false);

      setPhoneRuntimes((prev) =>
        prev.map((rt) => {
          if (rt.offline) return rt;
          const g = guardsRef.current.get(rt.participantId);
          const d = g?.applyCommand(syncedCommit, estNow);
          return { ...rt, lastDecision: d?.reason ?? rt.lastDecision };
        }),
      );
      setNowMono(monoNow);
      await refreshState(event.eventId);
      pushToast(`Live: ${targetTitle}`, 'success');
    },
    [
      event,
      approvedMap,
      draftTitle,
      draftTimeline,
      draftSafety,
      reducedMotionFallback,
      appendWire,
      refreshState,
      pushToast,
    ],
  );

  // Quietly renew connected phones' bounded lease without tearing down interval on every tick
  const liveStatus = liveManifest?.status ?? null;
  const liveShowVersion = liveManifest?.showVersion ?? null;
  const liveEpoch = liveManifest?.authorityEpoch ?? null;
  useEffect(() => {
    if (liveStatus !== 'COMMITTED') return;
    const id = window.setInterval(() => {
      const current = liveManifestRef.current;
      if (!current || current.status !== 'COMMITTED') return;
      const monoNow = performance.now();
      const estNow = serverOriginRef.current + (monoNow - monoOriginRef.current);
      if (estNow > current.startAtMs + current.durationMs) return;
      const nextLease = estNow + PROTOCOL_LIMITS.maxLeaseDurationMs;
      const renewMsg: CompactControlMessage = {
        t: 'RENEW',
        v: 1,
        e: current.authorityEpoch,
        s: current.showVersion,
        l: nextLease,
      };
      setLiveManifest((prev) => (prev && prev.status === 'COMMITTED' ? { ...prev, leaseUntilMs: nextLease } : prev));
      setPhoneRuntimes((prev) =>
        prev.map((rt) => {
          if (rt.offline) return rt;
          const g = guardsRef.current.get(rt.participantId);
          g?.applyCommand(renewMsg, estNow);
          return rt;
        }),
      );
    }, 10_000);
    return () => window.clearInterval(id);
  }, [liveStatus, liveShowVersion, liveEpoch]);

  const evaluatePhoneLiveColor = useCallback(
    (participantId: string, u: number, v: number): { hex: string; reason: string } => {
      const rt = phoneRuntimes.find((r) => r.participantId === participantId);
      if (rt?.localExited) return { hex: NEUTRAL_HEX, reason: 'LOCAL_EXIT' };
      const g = guardsRef.current.get(participantId);
      if (!liveManifest || !g || !g.isLeaseActive(estimatedServerNowMs)) {
        return { hex: NEUTRAL_HEX, reason: rt?.lastDecision ?? 'STANDBY' };
      }
      const res = evaluateShowManifestAtTime(liveManifest, u, v, estimatedServerNowMs, {
        participantId,
        preSampledImageColors,
      });
      return { hex: res.hex, reason: res.reason };
    },
    [phoneRuntimes, liveManifest, estimatedServerNowMs, preSampledImageColors],
  );

  return (
    <ControllerContext.Provider
      value={{
        theme,
        toggleTheme: () => setTheme((t) => (t === 'night' ? 'day' : 'night')),
        activeView,
        setActiveView,
        event,
        zone: INITIAL_ZONE,
        participants,
        approvedMap,
        lastScanResult,
        lastPoseNote,
        draftTitle,
        setDraftTitle,
        draftTimeline,
        draftSafety,
        setDraftSafety,
        reducedMotionFallback,
        setReducedMotionFallback,
        preSampledImageColors,
        setPreSampledImageColors,
        photoSource,
        photoCropMode,
        photoSampled,
        setUploadedPhoto,
        setPhotoCropMode,
        addTimelineStep,
        updateTimelineStep,
        removeTimelineStep,
        moveTimelineStep,
        replaceDraftFromAi,
        liveManifest,
        previewManifest,
        qualityReport,
        phoneRuntimes,
        wireLog,
        auditLog,
        ntpSamples,
        ntpEstimate,
        estimatedServerNowMs,
        lastCommitMsg,
        updateEventDetails,
        closeEvent,
        reopenDemoEvent,
        addParticipantPhone,
        moveParticipantManually,
        runOpticalScan,
        runArPoseSimulation,
        approveMap,
        setDemoCrowdSize,
        crowdSize,
        approveCurrentShow,
        prepareLiveShow,
        commitLiveShow,
        renewLiveLease,
        emergencyStop,
        replayStaleCommitTest,
        togglePhoneOffline,
        togglePhoneLocalExit,
        evaluatePhoneLiveColor,
        goLiveNow,
        selectQuickLook,
        previewOverride,
        hasUnsavedMapChanges,
        qrModalOpen,
        setQrModalOpen,
        toastMsg,
        pushToast,
      }}
    >
      {children}
    </ControllerContext.Provider>
  );
};

export function useController(): ControllerContextValue {
  const ctx = useContext(ControllerContext);
  if (!ctx) throw new Error('useController must be used inside ControllerProvider');
  return ctx;
}
