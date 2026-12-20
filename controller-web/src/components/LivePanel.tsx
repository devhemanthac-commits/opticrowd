import React, { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  ArrowLeftRight,
  Camera,
  CheckCircle2,
  LogOut,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Square,
  Users,
} from 'lucide-react';
import {
  evaluateEffectColor,
  evaluateShowManifestAtTime,
  rgbToHex,
  type EffectType,
  type ShowManifest,
} from '../../../Core/src/index.ts';
import { CONTROLLER_AWS_CONFIG } from '../config/awsClient';
import {
  clearStoredSession,
  completeNewPasswordChallenge,
  confirmForgotPasswordWithCognito,
  confirmSignUpWithCognito,
  forgotPasswordWithCognito,
  loadStoredSession,
  refreshCognitoSession,
  resendConfirmationCode,
  signInWithCognito,
  signUpWithCognito,
  type CognitoSession,
} from '../config/cognitoAuth';

interface OrganizerEventSummary {
  readonly eventId: string;
  readonly joinCode: string;
  readonly name: string;
  readonly venue: string;
  readonly status: 'DRAFT' | 'OPEN' | 'CLOSED';
  readonly updatedAtMs: number;
}

interface LiveSlot {
  readonly slot: 'TL' | 'TR' | 'BL' | 'BR';
  readonly label: string;
  readonly u: number;
  readonly v: number;
  readonly occupied: boolean;
  readonly participantId: string | null;
  readonly displayName?: string | null;
  readonly markerId: number | null;
  readonly approvedPos?: { u: number; v: number; mappingSource: string } | null;
  readonly mappingSource?: string;
  readonly positionStale?: boolean;
  readonly motionState?: string;
  readonly trackingState?: string;
  readonly arCapability?: string | null;
  readonly connected: boolean;
  readonly ready: boolean;
  readonly syncUncertaintyMs: number | null;
}

interface DraftMapInfo {
  readonly draftVersion?: number;
  readonly receivedAtMs?: number;
  readonly acceptedCount: number;
  readonly expectedCount: number;
  readonly rejectedCount: number;
  readonly anchorDriftDetected?: boolean;
  readonly participants: Record<
    string,
    { participantId: string; markerId: number | null; u: number; v: number; mappingSource: string; uncertainty: number }
  >;
  readonly warnings: string[];
}

interface LiveSnapshot {
  readonly mode: string;
  readonly serverNowMs: number;
  readonly eventId: string;
  readonly joinCode: string;
  readonly name: string;
  readonly venue: string;
  readonly eventStatus: 'DRAFT' | 'OPEN' | 'CLOSED';
  readonly mapVersion: number;
  readonly authorityEpoch: number;
  readonly showVersion: number;
  readonly showStatus: string;
  readonly manifest: ShowManifest | null;
  readonly startAtMs: number | null;
  readonly durationMs: number;
  readonly leaseUntilMs: number | null;
  readonly slots: readonly LiveSlot[];
  readonly occupiedCount: number;
  readonly connectedCount: number;
  readonly readyCount: number;
  readonly hasDraftMap?: boolean;
  readonly draftMap?: DraftMapInfo | null;
  readonly cameraSessionsCount?: number;
}

const PRESET_OPTIONS: readonly { readonly id: EffectType; readonly label: string }[] = [
  { id: 'LR_LIGHT_TO_DARK', label: 'Light → Dark (L–R)' },
  { id: 'TB_LIGHT_TO_DARK', label: 'Light → Dark (Top–Bot)' },
  { id: 'CORNER_SPECTRUM', label: '4-Corner Hue (Pos)' },
  { id: 'STAGE_ZONES', label: 'Color Zones (Pos)' },
  { id: 'SPLIT_LR', label: 'Split L/R (Pos)' },
  { id: 'RADIAL_SPOTLIGHT', label: 'Spotlight (Pos)' },
  { id: 'GRADIENT', label: 'Gradient (Pos)' },
  { id: 'WAVE', label: 'Wave' },
  { id: 'RIPPLE', label: 'Ripple' },
  { id: 'RAINBOW', label: 'Rainbow' },
  { id: 'SNOWFALL', label: 'Snowfall' },
  { id: 'GENTLE_DISCO', label: 'Warm Pulse' },
  { id: 'SOLID', label: 'Solid' },
  { id: 'SNOWFLAKE', label: 'Snowflake' },
  { id: 'CHRISTMAS_TREE', label: 'Tree' },
  { id: 'COUNTDOWN', label: 'Countdown' },
];

const QUICK_PALETTES: readonly { readonly name: string; readonly colors: readonly [string, string, string] }[] = [
  { name: 'Origin -> Blue / Coral', colors: ['#0E2447', '#3B82F6', '#FF6848'] },
  { name: 'Arctic Winter', colors: ['#0E2447', '#3B82F6', '#7DD3FC'] },
  { name: 'Sunset Coral', colors: ['#1A1014', '#D93B25', '#FBBF49'] },
  { name: 'Emerald Aurora', colors: ['#062018', '#3CDCA8', '#D1FAE5'] },
  { name: 'Neon Violet', colors: ['#140A24', '#A855F7', '#FF6B52'] },
];

const StageColorBackdrop: React.FC<{
  effect: EffectType;
  palette: readonly string[];
  speedHz: number;
  directionDeg: number;
  maxBrightness: number;
  nowMs: number;
  manifest: ShowManifest | null;
  isLive: boolean;
}> = ({ effect, palette, speedHz, directionDeg, maxBrightness, nowMs, manifest, isLive }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const v = y / Math.max(1, h - 1);
      for (let x = 0; x < w; x++) {
        const u = x / Math.max(1, w - 1);
        const rgb =
          isLive && manifest
            ? evaluateShowManifestAtTime(manifest, u, v, nowMs).color
            : evaluateEffectColor(
                {
                  id: 'backdrop',
                  effect,
                  offsetMs: 0,
                  durationMs: 60_000,
                  transitionInMs: 0,
                  palette,
                  parameters: { speedHz, directionDeg, originU: 0.5, originV: 0.5, seed: 2027, countdownFrom: 5 },
                },
                u,
                v,
                nowMs % 60_000,
                { safetyProfile: { maxBrightness, maxTransitionHz: 1.5, reducedMotion: false } },
              );
        const idx = (y * w + x) * 4;
        img.data[idx] = rgb.r;
        img.data[idx + 1] = rgb.g;
        img.data[idx + 2] = rgb.b;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [effect, palette, speedHz, directionDeg, maxBrightness, nowMs, manifest, isLive]);

  return (
    <canvas
      ref={ref}
      width={48}
      height={30}
      className="absolute inset-0 w-full h-full pointer-events-none opacity-40"
      aria-hidden="true"
    />
  );
};

const venue = document.querySelector<HTMLMetaElement>('meta[name="opticrowd-venue"]')?.content;
const leaf = document.querySelector<HTMLMetaElement>('meta[name="opticrowd-leaf"]')?.content;
const nativeVenue = venue && leaf ? { venue: new URL(venue).hostname, leaf } : null;
const API_BASE = venue ? '/api' : CONTROLLER_AWS_CONFIG.httpApiBaseUrl.replace(/\/+$/, '');
const DEFAULT_ATTENDEE_ORIGIN =
  (import.meta.env.VITE_ATTENDEE_ORIGIN as string | undefined)?.replace(/\/+$/, '') ||
  `${location.protocol}//${location.hostname}:5174`;
const ATTENDEE_ORIGIN_STORAGE_KEY = 'opticrowd.attendee.origin';
const previousEvent = new URLSearchParams(location.search).get('event') || '';
const newEventId = () => 'evt_' + crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36);
const newJoinCode = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 900000));

export const LivePanel: React.FC = () => {
  const [android, setAndroid] = useState(true);
  const [attendeeOrigin, setAttendeeOrigin] = useState<string>(() => {
    try {
      return localStorage.getItem(ATTENDEE_ORIGIN_STORAGE_KEY) || DEFAULT_ATTENDEE_ORIGIN;
    } catch {
      return DEFAULT_ATTENDEE_ORIGIN;
    }
  });
  const [session, setSession] = useState<CognitoSession | null>(() => (venue ? null : loadStoredSession()));
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [organizerName, setOrganizerName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [forgotStage, setForgotStage] = useState<'email' | 'code'>('email');
  const [pendingConfirmEmail, setPendingConfirmEmail] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [pendingChallenge, setPendingChallenge] = useState<{ sessionToken: string; username: string } | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [awsBackendStatus, setAwsBackendStatus] = useState<'checking' | 'ready' | 'not-deployed'>('checking');
  const [myEvents, setMyEvents] = useState<readonly OrganizerEventSummary[]>([]);
  const [loadingMyEvents, setLoadingMyEvents] = useState(false);

  const [eventId, setEventId] = useState(() => previousEvent || newEventId());
  const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null);
  const [loadingInitialEvent, setLoadingInitialEvent] = useState(() => Boolean(previousEvent && venue));
  const [pollError, setPollError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Real look & color configuration (sent verbatim to backend on Prepare Show / live update)
  const [selectedEffect, setSelectedEffect] = useState<EffectType>('STAGE_ZONES');
  const [palA, setPalA] = useState('#0E2447');
  const [palB, setPalB] = useState('#3B82F6');
  const [palC, setPalC] = useState('#FF6848');
  const [speedHz, setSpeedHz] = useState(0.25);
  const [directionDeg, setDirectionDeg] = useState(35);
  const [maxBrightness, setMaxBrightness] = useState(0.9);
  const [durationSec, setDurationSec] = useState(60);

  const canvasRef = useRef<HTMLDivElement>(null);
  const [pendingPositions, setPendingPositions] = useState<Record<string, { u: number; v: number }> | null>(null);
  const pendingPositionsRef = useRef<Record<string, { u: number; v: number }> | null>(null);
  const [draggingPid, setDraggingPid] = useState<string | null>(null);
  const [savingPositions, setSavingPositions] = useState(false);
  const [autoApplyDrag, setAutoApplyDrag] = useState(true);
  const [autoApproveCamera, setAutoApproveCamera] = useState(true);
  const [autoApprovedNotice, setAutoApprovedNotice] = useState<string | null>(null);
  const lastAutoApprovedKeyRef = useRef<string>('');
  const [applyingLiveStyle, setApplyingLiveStyle] = useState(false);
  const [swapMode, setSwapMode] = useState(false);
  const [swapFirstPid, setSwapFirstPid] = useState<string | null>(null);

  const pairingBox = useRef<HTMLDivElement>(null);
  const [cameraPairing, setCameraPairing] = useState<{
    sessionId: string;
    pairingPayload: string;
    expiresAtMs: number;
  } | null>(null);

  const [draftCode, setDraftCode] = useState(newJoinCode);
  const [draftName, setDraftName] = useState('');
  const [draftVenue, setDraftVenue] = useState('Main Stage');
  const [draftStatus, setDraftStatus] = useState<'OPEN' | 'CLOSED'>('OPEN');

  const [nowMs, setNowMs] = useState(() => Date.now());
  const clockOffsetRef = useRef(0);

  // Check whether AWS routes beyond /health are actually deployed yet
  useEffect(() => {
    if (venue) return;
    let active = true;
    void fetch(`${API_BASE}/events/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'PROBE' }),
    })
      .then((res) => {
        if (!active) return;
        // 404 JSON from Lambda returns error:'EVENT_NOT_FOUND'; raw API Gateway missing route returns message:'Not Found'
        return res.json().then((j: Record<string, unknown>) => {
          if (!active) return;
          if (res.status === 404 && j['message'] === 'Not Found' && !j['error']) {
            setAwsBackendStatus('not-deployed');
          } else {
            setAwsBackendStatus('ready');
          }
        });
      })
      .catch(() => {
        if (active) setAwsBackendStatus('not-deployed');
      });
    return () => {
      active = false;
    };
  }, []);

  const ensureValidIdToken = useCallback(async (): Promise<string> => {
    if (!session) throw new Error('Sign in as an organizer first.');
    if (session.expiresAtMs - Date.now() > 60_000) {
      return session.idToken;
    }
    const refreshed = await refreshCognitoSession(session);
    setSession(refreshed);
    return refreshed.idToken;
  }, [session]);

  const callApi = useCallback(
    async <T,>(path: string, method = 'GET', body?: unknown): Promise<T> => {
      const auth: Record<string, string> = venue
        ? { 'x-opticrowd-console': '1' }
        : { authorization: 'Bearer ' + (await ensureValidIdToken()) };
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: {
          accept: 'application/json',
          'cache-control': 'no-store',
          ...auth,
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        if (res.status === 404 && json['message'] === 'Not Found' && !json['error']) {
          throw new Error('AWS backend routes are not deployed yet (HTTP 404). Run the CloudShell deploy script first.');
        }
        throw new Error(String(json['message'] || json['error'] || `HTTP ${res.status}`));
      }
      return json as T;
    },
    [ensureValidIdToken],
  );

  const generation = useRef(0);
  const showEvent = (snap: LiveSnapshot) => {
    generation.current++;
    setSnapshot(snap);
    setEventId(snap.eventId);
    setDraftCode(snap.joinCode);
    setDraftName(snap.name);
    setDraftVenue(snap.venue);
    setDraftStatus(snap.eventStatus === 'CLOSED' ? 'CLOSED' : 'OPEN');
    setCameraPairing(null);
    setPendingPositions(null);
    setDraggingPid(null);
    setErrorMsg(null);
    history.replaceState(null, '', '?event=' + encodeURIComponent(snap.eventId));
  };

  const loadMyEvents = useCallback(async () => {
    if (venue || !session) return;
    setLoadingMyEvents(true);
    try {
      const res = await callApi<{ events: OrganizerEventSummary[] }>('/events');
      setMyEvents(res.events ?? []);
    } catch {
      // Ignore transient errors while fetching list
    } finally {
      setLoadingMyEvents(false);
    }
  }, [session, callApi]);

  useEffect(() => {
    if (session && !venue && !snapshot) {
      void loadMyEvents();
    }
  }, [session, snapshot, loadMyEvents]);

  const refresh = useCallback(
    async (targetEventId?: string) => {
      const eid = (targetEventId ?? eventId).trim();
      if ((!venue && !session) || !eid) return null;
      const requestGeneration = generation.current;
      try {
        const snap = await callApi<LiveSnapshot>(`/events/${encodeURIComponent(eid)}/organizer/snapshot`);
        if (requestGeneration !== generation.current) return null;
        clockOffsetRef.current = snap.serverNowMs - Date.now();
        if (targetEventId) showEvent(snap);
        else setSnapshot(snap);
        setPollError(null);
        return snap;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach backend';
        if (requestGeneration !== generation.current) return null;
        if (targetEventId) setErrorMsg(msg);
        else setPollError('Connection interrupted — retrying (' + msg + ')');
        return null;
      }
    },
    [callApi, eventId, session],
  );

  useEffect(() => {
    if (previousEvent && (venue || session)) {
      setLoadingInitialEvent(true);
      void refresh(previousEvent).finally(() => setLoadingInitialEvent(false));
    }
  }, [session?.sub]);

  // Poll real connected phones & state from backend (in-flight guarded for ~0.45s live updates)
  useEffect(() => {
    if ((!venue && !session) || !snapshot) return;
    let cancelled = false;
    let timerId: number | null = null;

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      timerId = window.setTimeout(() => void tick(), delayMs);
    };

    const tick = async () => {
      if (cancelled) return;
      if (!document.hidden) {
        await refresh();
      }
      scheduleNext(document.hidden ? 2_500 : venue ? 450 : 450);
    };

    const onVis = () => {
      if (!document.hidden && !cancelled) {
        if (timerId !== null) window.clearTimeout(timerId);
        void tick();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    scheduleNext(450);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [session, snapshot !== null, refresh]);

  // Auto-renew active 30s playback lease every 10s
  useEffect(() => {
    if (!snapshot || (snapshot.showStatus !== 'COMMITTED' && snapshot.showStatus !== 'PLAYING')) return;
    const epoch = snapshot.authorityEpoch;
    const showVersion = snapshot.showVersion;
    const id = window.setInterval(() => {
      void callApi(`/events/${encodeURIComponent(snapshot.eventId)}/control/renew`, 'POST', {
        epoch,
        showVersion,
        leaseMs: 30_000,
      }).catch(() => setErrorMsg('Lease renewal failed. Check backend connectivity.'));
    }, 10_000);
    return () => window.clearInterval(id);
  }, [snapshot?.eventId, snapshot?.showStatus, snapshot?.authorityEpoch, snapshot?.showVersion, callApi]);

  // Animate canvas colors ONLY when show is live or connected phones are previewing
  useEffect(() => {
    if (!snapshot) return;
    const active = snapshot.showStatus === 'COMMITTED' || snapshot.showStatus === 'PLAYING';
    if (!active && snapshot.connectedCount === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [snapshot?.showStatus, snapshot?.connectedCount, snapshot !== null]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setErrorMsg(null);
    setAuthNotice(null);
    try {
      const result = await signInWithCognito(email, password);
      if (result.status === 'NEW_PASSWORD_REQUIRED') {
        setPendingChallenge({ sessionToken: result.sessionToken, username: result.username });
      } else {
        if (!result.session.groups.includes('organizer')) {
          clearStoredSession();
          throw new Error('This account is not in the Cognito organizer group.');
        }
        setSession(result.session);
        setPassword('');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setErrorMsg(null);
    setAuthNotice(null);
    try {
      if (password !== confirmPassword) {
        throw new Error('Passwords do not match.');
      }
      const res = await signUpWithCognito(email, password, organizerName);
      if (res.userConfirmed) {
        setAuthMode('signin');
        setConfirmPassword('');
        setAuthNotice('Organizer account created. Sign in below.');
      } else {
        setPendingConfirmEmail(res.username);
        setAuthNotice(`Verification code sent to ${res.username}.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-up failed';
      setErrorMsg(
        /sign\s*up is not permitted/i.test(msg)
          ? 'Self-signup is currently disabled on this Cognito pool (AllowAdminCreateUserOnly: true). Update stack template first.'
          : msg,
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleConfirmSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingConfirmEmail) return;
    setAuthBusy(true);
    setErrorMsg(null);
    setAuthNotice(null);
    try {
      await confirmSignUpWithCognito(pendingConfirmEmail, verificationCode);
      setPendingConfirmEmail(null);
      setVerificationCode('');
      setConfirmPassword('');
      setAuthMode('signin');
      setAuthNotice('Email verified! Sign in below with your organizer email and password.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setErrorMsg(null);
    setAuthNotice(null);
    try {
      if (forgotStage === 'email') {
        await forgotPasswordWithCognito(email);
        setForgotStage('code');
        setAuthNotice(`Reset code sent to ${email.trim().toLowerCase()}.`);
      } else {
        await confirmForgotPasswordWithCognito(email, verificationCode, password);
        setForgotStage('email');
        setVerificationCode('');
        setPassword('');
        setAuthMode('signin');
        setAuthNotice('Password reset! Sign in with your new password.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResendCode = async () => {
    if (!pendingConfirmEmail) return;
    setAuthBusy(true);
    setErrorMsg(null);
    try {
      await resendConfirmationCode(pendingConfirmEmail);
      setAuthNotice(`Sent a fresh code to ${pendingConfirmEmail}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not resend code');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCompletePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingChallenge) return;
    setAuthBusy(true);
    setErrorMsg(null);
    try {
      const next = await completeNewPasswordChallenge(
        pendingChallenge.username,
        pendingChallenge.sessionToken,
        newPassword,
      );
      if (!next.groups.includes('organizer')) {
        clearStoredSession();
        throw new Error('This account is not in the Cognito organizer group.');
      }
      setPendingChallenge(null);
      setNewPassword('');
      setSession(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Password update failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = () => {
    clearStoredSession();
    setSession(null);
    setSnapshot(null);
    setCameraPairing(null);
    setErrorMsg(null);
    history.replaceState(null, '', location.pathname);
  };

  const handleCreateEvent = async () => {
    try {
      const created = await callApi<LiveSnapshot>('/events', 'POST', {
        eventId: eventId.trim(),
        joinCode: draftCode.trim().toUpperCase(),
        name: draftName.trim(),
        venue: draftVenue.trim(),
        status: 'OPEN',
      });
      showEvent(created);
      void loadMyEvents();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create event');
    }
  };

  const handleSaveEvent = async () => {
    try {
      const updated = await callApi<LiveSnapshot>(`/events/${encodeURIComponent(eventId)}`, 'PATCH', {
        joinCode: draftCode.trim().toUpperCase(),
        name: draftName.trim(),
        venue: draftVenue.trim(),
        status: draftStatus,
      });
      showEvent(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save event');
    }
  };

  const buildManifestPayload = (
    eff = selectedEffect,
    colors: readonly [string, string, string] = [palA, palB, palC],
  ) => {
    const durationMs = Math.max(10_000, Math.min(300_000, durationSec * 1000));
    const palette = eff === 'SOLID' ? [colors[1]] : [colors[0], colors[1], colors[2]];
    return {
      title: `${PRESET_OPTIONS.find((p) => p.id === eff)?.label ?? eff} Look`,
      durationMs,
      timeline: [
        {
          id: `show_${eff.toLowerCase()}`,
          effect: eff,
          offsetMs: 0,
          durationMs,
          transitionInMs: 350,
          palette,
          parameters: {
            speedHz,
            directionDeg,
            originU: 0.5,
            originV: 0.5,
            seed: 2027,
            ...(eff === 'COUNTDOWN' ? { countdownFrom: 5 } : {}),
          },
        },
      ],
      safetyProfile: {
        maxBrightness,
        maxTransitionHz: 1.5,
        reducedMotion: false,
      },
      reducedMotionFallback: {
        effect: 'SOLID',
        palette: [colors[1]],
      },
    };
  };

  const handlePrepare = async () => {
    try {
      const manifest = buildManifestPayload();
      const res = await callApi<{ snapshot: LiveSnapshot }>(
        `/events/${encodeURIComponent(eventId)}/control/prepare`,
        'POST',
        { manifest, prepareWindowMs: 25_000 },
      );
      generation.current++;
      setSnapshot(res.snapshot);
      setCameraPairing(null);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Prepare failed');
    }
  };

  const handleApplyStyleLive = async (
    eff = selectedEffect,
    colors: readonly [string, string, string] = [palA, palB, palC],
  ) => {
    if (!snapshot) return;
    setApplyingLiveStyle(true);
    setErrorMsg(null);
    try {
      const manifest = buildManifestPayload(eff, colors);
      const prep = await callApi<{ epoch: number; showVersion: number; snapshot: LiveSnapshot }>(
        `/events/${encodeURIComponent(eventId)}/control/prepare`,
        'POST',
        { manifest, prepareWindowMs: 15_000, replaceActive: true },
      );
      const committed = await callApi<{ snapshot: LiveSnapshot }>(
        `/events/${encodeURIComponent(eventId)}/control/commit`,
        'POST',
        {
          epoch: prep.epoch,
          showVersion: prep.showVersion,
          mapVersion: prep.snapshot.mapVersion,
          leadTimeMs: 400,
          leaseMs: 30_000,
        },
      );
      generation.current++;
      setSnapshot(committed.snapshot);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update live look');
    } finally {
      setApplyingLiveStyle(false);
    }
  };

  const handleCommit = async () => {
    if (!snapshot) return;
    try {
      const res = await callApi<{ snapshot: LiveSnapshot }>(
        `/events/${encodeURIComponent(eventId)}/control/commit`,
        'POST',
        {
          epoch: snapshot.authorityEpoch,
          showVersion: snapshot.showVersion,
          mapVersion: snapshot.mapVersion,
          leadTimeMs: 3_000,
          leaseMs: 30_000,
        },
      );
      generation.current++;
      setSnapshot(res.snapshot);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Commit failed');
    }
  };

  const handleStop = async () => {
    try {
      const res = await callApi<{ snapshot: LiveSnapshot }>(
        `/events/${encodeURIComponent(eventId)}/control/stop`,
        'POST',
      );
      generation.current++;
      setSnapshot(res.snapshot);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Stop failed');
    }
  };

  const releaseStaleSlot = async (slot: LiveSlot) => {
    if (!venue || !slot.participantId || slot.connected) return;
    try {
      await callApi(`/events/${encodeURIComponent(eventId)}/leave`, 'POST', { participantId: slot.participantId });
      await refresh();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Unable to release this slot.');
    }
  };

  const handleOpenScannerPairing = async () => {
    try {
      const res = await callApi<{ sessionId: string; pairingCode: string; expiresAtMs: number }>(
        `/events/${encodeURIComponent(eventId)}/camera-sessions`,
        'POST',
        { zoneId: 'ZONE_A', ...(venue ? { replacePairing: true } : {}) },
      );
      const pairingPayload =
        venue && !android
          ? venue + '/scanner/#' + new URLSearchParams({ eventId, session: res.sessionId, pair: res.pairingCode })
          : JSON.stringify({
              ...nativeVenue,
              type: 'opticrowd_scanner_pair',
              eventId,
              sessionId: res.sessionId,
              pairingCode: res.pairingCode,
            });
      setCameraPairing({ sessionId: res.sessionId, pairingPayload, expiresAtMs: res.expiresAtMs });
      requestAnimationFrame(() => pairingBox.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not open scanner session');
    }
  };

  const handleApproveDraftMap = async (autoTriggered = false) => {
    try {
      const liveNow = snapshot?.showStatus === 'COMMITTED' || snapshot?.showStatus === 'PLAYING';
      const res = await callApi<{ snapshot: LiveSnapshot }>(
        `/events/${encodeURIComponent(eventId)}/maps/approve`,
        'POST',
        { forceBoundary: liveNow },
      );
      generation.current++;
      setSnapshot(res.snapshot);
      setCameraPairing(null);
      pendingPositionsRef.current = null;
      setPendingPositions(null);
      setErrorMsg(null);
      if (autoTriggered) {
        setAutoApprovedNotice(`Auto-approved camera scan → Map v${res.snapshot.mapVersion}`);
      } else {
        setAutoApprovedNotice(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Approve map failed');
    }
  };

  useEffect(() => {
    const draft = snapshot?.draftMap;
    if (!snapshot || !draft || !autoApproveCamera) return;
    if (snapshot.showStatus === 'PREPARED') return;
    if (draft.acceptedCount <= 0 || draft.anchorDriftDetected) return;
    if (draft.draftVersion !== undefined && draft.draftVersion <= snapshot.mapVersion) return;

    const coordsSig = Object.entries(draft.participants)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, p]) => `${k}=${p.u.toFixed(2)},${p.v.toFixed(2)}`)
      .join('|');
    const draftKey = `${snapshot.eventId}:${snapshot.mapVersion}:${draft.draftVersion ?? 0}:${draft.receivedAtMs ?? 0}:${coordsSig}`;
    if (lastAutoApprovedKeyRef.current === draftKey) return;
    lastAutoApprovedKeyRef.current = draftKey;
    void handleApproveDraftMap(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, autoApproveCamera]);

  const clampUv = (val: number) => Math.round(Math.min(1.0, Math.max(0.0, val)) * 100) / 100;

  const updateDraggedPosition = (clientX: number, clientY: number, pid: string) => {
    const el = canvasRef.current;
    if (!el || !snapshot) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const u = clampUv((clientX - rect.left) / rect.width);
    const v = clampUv((clientY - rect.top) / rect.height);
    const base: Record<string, { u: number; v: number }> = pendingPositionsRef.current
      ? { ...pendingPositionsRef.current }
      : {};
    for (const s of snapshot.slots) {
      if (s.occupied && s.participantId && !base[s.participantId]) {
        base[s.participantId] = { u: s.u, v: s.v };
      }
    }
    base[pid] = { u, v };
    pendingPositionsRef.current = base;
    setPendingPositions(base);
  };

  const handleSaveManualPositions = async (overrideMap?: Record<string, { u: number; v: number }> | null) => {
    const sourceMap = overrideMap ?? pendingPositionsRef.current ?? pendingPositions;
    if (!snapshot || !sourceMap) return;
    setSavingPositions(true);
    setErrorMsg(null);
    try {
      const participants: Record<
        string,
        { participantId: string; markerId: number | null; u: number; v: number; mappingSource: string; uncertainty: number }
      > = {};
      for (const s of snapshot.slots) {
        if (!s.occupied || !s.participantId) continue;
        const edited = sourceMap[s.participantId];
        if (!venue && !edited) continue;
        const u = edited ? edited.u : s.u;
        const v = edited ? edited.v : s.v;
        const isZeroOrigin = u <= 0.005 && v <= 0.005;
        const moved = Boolean(edited && (Math.abs(edited.u - s.u) > 0.002 || Math.abs(edited.v - s.v) > 0.002));
        participants[s.participantId] = {
          participantId: s.participantId,
          markerId: s.markerId,
          u,
          v,
          mappingSource: isZeroOrigin ? 'ORIGIN_0_0' : moved ? 'MANUAL_GRID' : (s.mappingSource ?? 'MANUAL_GRID'),
          uncertainty: 0.01,
        };
      }
      const res = await callApi<{ snapshot: LiveSnapshot }>(
        `/events/${encodeURIComponent(eventId)}/maps/approve`,
        'POST',
        { participants, forceBoundary: isLive },
      );
      generation.current++;
      setSnapshot(res.snapshot);
      pendingPositionsRef.current = null;
      setPendingPositions(null);
      setCameraPairing(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save manual positions');
    } finally {
      setSavingPositions(false);
    }
  };

  const handleSetAllPositions = async (coordsFn: (slot: LiveSlot) => { u: number; v: number }) => {
    if (!snapshot) return;
    const next: Record<string, { u: number; v: number }> = {};
    for (const s of snapshot.slots) {
      if (s.occupied && s.connected && s.participantId) {
        next[s.participantId] = coordsFn(s);
      }
    }
    if (Object.keys(next).length > 0) {
      pendingPositionsRef.current = next;
      setPendingPositions(next);
      if (autoApplyDrag) {
        await handleSaveManualPositions(next);
      }
    }
  };

  const handleResetStandardGrid = () => {
    const defaults: Record<string, { u: number; v: number }> = {
      TL: { u: 0.25, v: 0.25 },
      TR: { u: 0.75, v: 0.25 },
      BL: { u: 0.25, v: 0.75 },
      BR: { u: 0.75, v: 0.75 },
    };
    void handleSetAllPositions((s) => defaults[s.slot]);
  };

  const handleResetOrigin = () => {
    void handleSetAllPositions(() => ({ u: 0, v: 0 }));
  };

  const executeSwapPair = async (pidA: string, pidB: string) => {
    if (!snapshot || pidA === pidB) return;
    const baseSource = pendingPositionsRef.current ?? pendingPositions;
    const next: Record<string, { u: number; v: number }> = {};
    for (const s of snapshot.slots) {
      if (s.occupied && s.participantId) {
        const cur = baseSource?.[s.participantId];
        next[s.participantId] = cur ? { ...cur } : { u: s.u, v: s.v };
      }
    }
    const posA = next[pidA];
    const posB = next[pidB];
    if (!posA || !posB) return;
    next[pidA] = posB;
    next[pidB] = posA;
    setSwapMode(false);
    setSwapFirstPid(null);
    pendingPositionsRef.current = next;
    setPendingPositions(next);
    await handleSaveManualPositions(next);
  };

  const handleSwapButton = () => {
    if (!snapshot) return;
    const joined = snapshot.slots.filter((s) => s.occupied && s.connected && s.participantId);
    if (joined.length < 2) return;
    if (joined.length === 2) {
      void executeSwapPair(joined[0]!.participantId!, joined[1]!.participantId!);
      return;
    }
    setSwapMode((cur) => {
      if (cur) setSwapFirstPid(null);
      return !cur;
    });
  };

  // ── 1. AUTH GATE (AWS mode only — strictly real Cognito, zero fake skip!) ───────────
  if (!venue && !session) {
    return (
      <div className="max-w-[440px] mx-auto pt-10 space-y-5">
        <div className="flex flex-col items-center text-center gap-3">
          <span
            className="w-12 h-12 rounded-2xl flex items-center justify-center text-white"
            style={{ background: 'var(--brand-gradient)' }}
          >
            <Sparkles className="w-6 h-6" />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em]" style={{ color: 'var(--primary-ink)' }}>
              AWS Production Controller · {CONTROLLER_AWS_CONFIG.region}
            </p>
            <h1 className="font-display text-[26px] font-bold">OptiCrowd Organizer Console</h1>
          </div>
          <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Sign in with your Amazon Cognito organizer account to create live events and control synchronized phone shows.
          </p>
        </div>

        {awsBackendStatus === 'not-deployed' && (
          <div
            role="status"
            className="rounded-[14px] p-3.5 text-[12px] leading-relaxed space-y-1"
            style={{ background: 'var(--caution-soft)', color: 'var(--caution-ink)', border: '1px solid rgba(251,191,73,0.28)' }}
          >
            <p className="font-bold">AWS Backend Not Deployed Yet (`opticrowd-dev`)</p>
            <p>
              <code>/health</code> is live on <code>{CONTROLLER_AWS_CONFIG.httpApiBaseUrl}</code>, but the event and sync routes return 404 until you run the deployment script in AWS CloudShell.
            </p>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-[14px] p-3.5 flex items-center gap-2 text-[13px]"
            style={{ background: 'var(--error-soft)', color: 'var(--error-ink)' }}
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {authNotice && (
          <div
            role="status"
            className="rounded-[14px] p-3.5 flex items-center gap-2 text-[13px]"
            style={{ background: 'var(--success-soft)', color: 'var(--success-ink)' }}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{authNotice}</span>
          </div>
        )}

        {pendingChallenge ? (
          <form onSubmit={(e) => void handleCompletePassword(e)} className="cc-panel p-6 space-y-4">
            <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              Set a permanent password for <strong>{pendingChallenge.username}</strong>.
            </p>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 8 characters)"
              className="w-full h-11 px-3.5 rounded-[12px] text-[13px]"
              style={{ background: 'var(--bg)', border: '1px solid var(--border-strong)', color: 'var(--text)' }}
            />
            <button
              type="submit"
              disabled={authBusy}
              className="w-full h-11 rounded-[12px] text-[13px] font-bold text-white cursor-pointer"
              style={{ background: 'var(--brand-gradient)' }}
            >
              {authBusy ? 'Updating…' : 'Set Password & Sign In'}
            </button>
          </form>
        ) : pendingConfirmEmail ? (
          <form onSubmit={(e) => void handleConfirmSignUp(e)} className="cc-panel p-6 space-y-4">
            <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              Enter the verification code sent to <strong>{pendingConfirmEmail}</strong>.
            </p>
            <input
              type="text"
              required
              inputMode="numeric"
              value={verificationCode}
              onChange={(e) => setVerificationCode(e.target.value)}
              placeholder="6-digit code"
              className="w-full h-11 px-3.5 rounded-[12px] text-[13px] font-mono tracking-[0.18em]"
              style={{ background: 'var(--bg)', border: '1px solid var(--border-strong)', color: 'var(--text)' }}
            />
            <button
              type="submit"
              disabled={authBusy}
              className="w-full h-11 rounded-[12px] text-[13px] font-bold text-white cursor-pointer"
              style={{ background: 'var(--brand-gradient)' }}
            >
              {authBusy ? 'Verifying…' : 'Verify Email'}
            </button>
            <div className="flex items-center justify-between text-[12px]" style={{ color: 'var(--text-muted)' }}>
              <button type="button" disabled={authBusy} onClick={() => void handleResendCode()} className="underline cursor-pointer">
                Resend code
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingConfirmEmail(null);
                  setVerificationCode('');
                  setAuthMode('signin');
                }}
                className="underline cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>
          </form>
        ) : (
          <form
            onSubmit={(e) =>
              void (authMode === 'signin'
                ? handleSignIn(e)
                : authMode === 'signup'
                  ? handleSignUp(e)
                  : handleForgotPasswordSubmit(e))
            }
            className="cc-panel p-6 space-y-4"
          >
            <div
              className="grid grid-cols-3 gap-1 p-1 rounded-[12px]"
              style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
              role="tablist"
              aria-label="Authentication mode"
            >
              {(['signin', 'signup', 'forgot'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={authMode === m}
                  onClick={() => {
                    setAuthMode(m);
                    setForgotStage('email');
                    setErrorMsg(null);
                    setAuthNotice(null);
                  }}
                  className="h-9 rounded-[9px] text-[12px] font-semibold cursor-pointer transition-colors"
                  style={{
                    background: authMode === m ? 'var(--cta-bg)' : 'transparent',
                    color: authMode === m ? 'var(--cta-text)' : 'var(--text-secondary)',
                  }}
                >
                  {m === 'signin' ? 'Sign In' : m === 'signup' ? 'Create Account' : 'Reset Password'}
                </button>
              ))}
            </div>

            {authMode === 'signup' && (
              <label className="venue-field">
                Organizer Name
                <input
                  id="organizer-name"
                  name="name"
                  type="text"
                  required
                  value={organizerName}
                  onChange={(e) => setOrganizerName(e.target.value)}
                  placeholder="e.g. Alex Rivera"
                />
              </label>
            )}

            <label className="venue-field">
              Organizer Email
              <input
                id="organizer-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
              />
            </label>

            {authMode === 'forgot' && forgotStage === 'code' && (
              <label className="venue-field">
                Email Reset Code
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  placeholder="6-digit code"
                  className="font-mono"
                />
              </label>
            )}

            {(authMode !== 'forgot' || forgotStage === 'code') && (
              <label className="venue-field">
                {authMode === 'forgot' ? 'New Password' : 'Password'}
                <input
                  id="organizer-password"
                  name="password"
                  type="password"
                  required
                  minLength={authMode === 'signin' ? undefined : 8}
                  autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={authMode === 'signin' ? 'Enter password' : 'Min 8 chars (A-Z, a-z, 0-9, symbol)'}
                />
              </label>
            )}
            {authMode === 'signup' && (
              <label className="venue-field">
                Confirm Password
                <input
                  id="organizer-confirm-password"
                  name="confirmPassword"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat password"
                />
              </label>
            )}
            <button
              type="submit"
              disabled={authBusy}
              className="w-full h-11 rounded-[12px] text-[13px] font-bold text-white cursor-pointer"
              style={{ background: 'var(--brand-gradient)' }}
            >
              {authBusy
                ? authMode === 'signup'
                  ? 'Creating account…'
                  : authMode === 'forgot'
                    ? 'Sending…'
                    : 'Signing in…'
                : authMode === 'signup'
                  ? 'Create Organizer Account'
                  : authMode === 'forgot'
                    ? forgotStage === 'email'
                      ? 'Send Reset Code'
                      : 'Save New Password'
                    : 'Sign In'}
            </button>
          </form>
        )}

        <p className="text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
          Cognito Pool <code>{CONTROLLER_AWS_CONFIG.cognitoUserPoolId}</code> · Client <code>{CONTROLLER_AWS_CONFIG.cognitoClientId}</code>
        </p>
      </div>
    );
  }

  // ── Derived real states (NEVER fake phones!) ───────────────────────────────────────
  const isLive = snapshot?.showStatus === 'COMMITTED' || snapshot?.showStatus === 'PLAYING';
  const validDraftMap =
    snapshot?.draftMap &&
    (snapshot.draftMap.draftVersion === undefined || snapshot.draftMap.draftVersion > snapshot.mapVersion) &&
    snapshot.draftMap.acceptedCount > 0
      ? snapshot.draftMap
      : null;
  const staleSlots = snapshot?.slots.filter((s) => s.occupied && s.connected && s.positionStale) ?? [];
  const estNow = nowMs + clockOffsetRef.current;
  const savedQrPayload = snapshot
    ? !android
      ? (venue
          ? venue + '/?code=' + encodeURIComponent(snapshot.joinCode)
          : `${attendeeOrigin.replace(/\/+$/, '')}/?mode=live&code=${encodeURIComponent(snapshot.joinCode)}&api=${encodeURIComponent(API_BASE)}`)
      : JSON.stringify({
          ...(nativeVenue ?? {}),
          app: 'opticrowd',
          eventId: snapshot.eventId,
          code: snapshot.joinCode,
        })
    : '';
  const hasUnsavedEventEdits =
    snapshot !== null &&
    (draftCode.trim().toUpperCase() !== snapshot.joinCode ||
      draftName.trim() !== snapshot.name ||
      draftVenue.trim() !== snapshot.venue ||
      draftStatus !== (snapshot.eventStatus === 'CLOSED' ? 'CLOSED' : 'OPEN'));

  const currentStep = !snapshot
    ? 1
    : snapshot.connectedCount === 0
      ? 1
      : snapshot.mapVersion <= 1 && !validDraftMap && !cameraPairing && !pendingPositions
        ? 2
        : snapshot.showStatus !== 'PREPARED' && !isLive
          ? 3
          : 4;

  return (
    <div className="space-y-5">
      {/* Structured Top Header */}
      <header className="cc-panel px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
            style={{ background: 'var(--brand-gradient)' }}
          >
            <Sparkles className="w-5 h-5" />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] flex items-center gap-1.5" style={{ color: 'var(--primary-ink)' }}>
              <ShieldCheck className="w-3.5 h-3.5" />
              {venue ? 'Local Venue Controller' : `AWS Live · ${session?.displayName ?? session?.email}`}
            </p>
            <h1 className="font-display text-[22px] font-bold leading-tight">
              {snapshot ? snapshot.name : 'Create or Load Live Event'}
            </h1>
            {snapshot && (
              <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                {snapshot.venue} · ID <code className="font-mono">{snapshot.eventId}</code>
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {snapshot && (
            <button
              type="button"
              disabled={isLive}
              onClick={() => {
                setSnapshot(null);
                setCameraPairing(null);
                history.replaceState(null, '', location.pathname);
              }}
              className="h-9 px-4 rounded-full text-[12px] font-semibold cursor-pointer"
              style={{ background: 'var(--surface-muted)', border: '1px solid var(--border-strong)' }}
            >
              Switch Event
            </button>
          )}
          {!venue && (
            <button
              type="button"
              onClick={handleSignOut}
              className="h-9 px-3.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{ background: 'var(--surface-muted)', border: '1px solid var(--border-strong)' }}
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          )}
          {snapshot && (
            <button
              type="button"
              onClick={() => void handleStop()}
              className="h-9 px-4 rounded-full text-[12px] font-bold text-white flex items-center gap-1.5 cursor-pointer"
              style={{ background: 'var(--error-solid)' }}
            >
              <Square className="w-3 h-3 fill-current" />
              Emergency Stop
            </button>
          )}
        </div>
      </header>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-[14px] p-3.5 flex items-center gap-2.5 text-[13px] font-medium"
          style={{ background: 'var(--error-soft)', color: 'var(--error-ink)' }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {pollError && (
        <div
          role="alert"
          className="rounded-[14px] p-3.5 flex items-center gap-2 text-[13px]"
          style={{ background: 'var(--caution-soft)', color: 'var(--caution-ink)' }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{pollError}</span>
        </div>
      )}

      {/* ── 2. CREATE / LOAD EVENT (No predefined fake event!) ────────────────────── */}
      {!snapshot ? (
        loadingInitialEvent ? (
          <div className="cc-panel p-8 max-w-[560px] mx-auto text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Loading event <code>{eventId}</code>…
          </div>
        ) : (
        <div className="cc-panel p-7 max-w-[560px] mx-auto space-y-5">
          {!venue && (
            <div className="space-y-2.5 pb-4" style={{ borderBottom: '1px solid var(--border)' }}>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[17px] font-bold">Your AWS Events</h2>
                <button
                  type="button"
                  onClick={() => void loadMyEvents()}
                  className="text-[12px] font-semibold underline cursor-pointer"
                  style={{ color: 'var(--primary-ink)' }}
                >
                  {loadingMyEvents ? 'Loading…' : 'Refresh list'}
                </button>
              </div>
              {myEvents.length === 0 ? (
                <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  No saved events found for {session?.email} yet. Create your first event below.
                </p>
              ) : (
                <div className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
                  {myEvents.map((ev) => (
                    <button
                      key={ev.eventId}
                      type="button"
                      onClick={() => void refresh(ev.eventId)}
                      className="w-full text-left rounded-[12px] px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer"
                      style={{ background: 'var(--bg)', border: '1px solid var(--border-strong)' }}
                    >
                      <div className="min-w-0">
                        <p className="text-[14px] font-bold truncate">{ev.name}</p>
                        <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                          {ev.venue} · Code <span className="font-mono font-semibold">{ev.joinCode}</span> · {ev.status}
                        </p>
                      </div>
                      <span
                        className="px-3 py-1 rounded-full text-[11px] font-bold text-white shrink-0"
                        style={{ background: 'var(--cta-bg)' }}
                      >
                        Open
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div>
            <h2 className="font-display text-[20px] font-bold">Start a Real Event</h2>
            <p className="text-[13px] mt-1" style={{ color: 'var(--text-secondary)' }}>
              {venue
                ? 'Create an event on this computer host or reload an existing event ID. Phones only appear once they scan and join.'
                : 'Create a new event in DynamoDB or enter an existing Event ID to manage connected phones.'}
            </p>
          </div>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void handleCreateEvent();
            }}
          >
            <label className="venue-field">
              Event Name
              <input
                required
                maxLength={80}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="e.g. Winter Finale"
              />
            </label>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="venue-field">
                Venue / Stage
                <input
                  required
                  maxLength={80}
                  value={draftVenue}
                  onChange={(e) => setDraftVenue(e.target.value)}
                />
              </label>
              <label className="venue-field">
                Join Code
                <input
                  required
                  minLength={3}
                  maxLength={24}
                  value={draftCode}
                  className="font-mono"
                  onChange={(e) => setDraftCode(e.target.value.toUpperCase())}
                />
              </label>
            </div>
            <label className="venue-field">
              Event ID
              <input
                required
                maxLength={64}
                className="font-mono"
                value={eventId}
                onChange={(e) => setEventId(e.target.value.trim())}
              />
            </label>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="submit"
                disabled={!draftName.trim() || !draftVenue.trim() || !eventId || !draftCode.trim()}
                className="flex-1 h-11 px-5 rounded-[12px] text-[13px] font-bold text-white flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                style={{ background: 'var(--brand-gradient)' }}
              >
                <Plus className="w-4 h-4 shrink-0" />
                Create Event
              </button>
              <button
                type="button"
                onClick={() => void refresh(eventId)}
                disabled={!eventId}
                className="h-11 px-5 rounded-[12px] text-[13px] font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                style={{ background: 'var(--surface-muted)', border: '1px solid var(--border-strong)' }}
              >
                <RefreshCw className="w-4 h-4 shrink-0" />
                Load Saved ID
              </button>
            </div>
          </form>
        </div>
        )
      ) : (
        <>
          {/* 4-Step Guided Flow Bar */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[12px]">
            {[
              { n: 1, title: '1. Phones Join', desc: `${snapshot.connectedCount} joined` },
              { n: 2, title: '2. Pair & Scan', desc: snapshot.mapVersion > 1 ? `Map v${snapshot.mapVersion}` : 'Start at (0,0)' },
              { n: 3, title: '3. Colors & Prepare', desc: snapshot.showStatus === 'PREPARED' ? `${snapshot.readyCount}/${snapshot.connectedCount} ready` : selectedEffect },
              { n: 4, title: '4. Go Live', desc: snapshot.showStatus },
            ].map((s) => {
              const active = currentStep === s.n;
              const done = currentStep > s.n;
              return (
                <div
                  key={s.n}
                  className="rounded-[14px] px-3.5 py-2.5"
                  style={{
                    background: active ? 'var(--primary-soft)' : 'var(--surface)',
                    border: active ? '1px solid var(--primary)' : '1px solid var(--border)',
                  }}
                >
                  <p className="font-bold" style={{ color: active ? 'var(--primary-ink)' : done ? 'var(--success-ink)' : 'var(--text)' }}>
                    {s.title}
                  </p>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {s.desc}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.85fr)] items-start">
            {/* LEFT COLUMN: Stage Canvas + Connected Devices + Colors Studio + Show Controls */}
            <div className="space-y-5">
              {/* Stage Canvas Card */}
              <section className="cc-panel p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-[17px] font-bold flex items-center gap-2">
                      <Users className="w-4 h-4" style={{ color: 'var(--primary)' }} />
                      Crowd Stage Map ({snapshot.connectedCount} joined · {snapshot.readyCount}/{snapshot.connectedCount} ready)
                    </h2>
                    <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                      Show: <strong>{snapshot.showStatus}</strong> · Epoch {snapshot.authorityEpoch} · v{snapshot.showVersion} · Map v{snapshot.mapVersion}
                      {snapshot.connectedCount > 0 ? ' · Drag any phone or walk 2 steps to update color live' : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {snapshot.connectedCount > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setAutoApplyDrag((v) => !v)}
                          className="h-8 px-3 rounded-full text-[11px] font-semibold cursor-pointer"
                          style={{
                            background: autoApplyDrag ? 'var(--primary-soft)' : 'var(--surface-muted)',
                            color: autoApplyDrag ? 'var(--primary-ink)' : 'var(--text-secondary)',
                            border: autoApplyDrag ? '1px solid var(--primary)' : '1px solid var(--border-strong)',
                          }}
                        >
                          {autoApplyDrag ? 'Live Drag Sync: ON' : 'Live Drag Sync: OFF'}
                        </button>
                        <button
                          type="button"
                          onClick={handleResetOrigin}
                          className="h-8 px-3 rounded-full text-[11px] font-semibold cursor-pointer"
                          style={{ background: 'var(--surface-muted)', border: '1px solid var(--border-strong)' }}
                        >
                          Reset (0,0)
                        </button>
                        <button
                          type="button"
                          onClick={handleResetStandardGrid}
                          className="h-8 px-3 rounded-full text-[11px] font-semibold cursor-pointer"
                          style={{ background: 'var(--surface-muted)', border: '1px solid var(--border-strong)' }}
                        >
                          2×2 Spread
                        </button>
                        {snapshot.connectedCount >= 2 && (
                          <button
                            type="button"
                            disabled={savingPositions}
                            onClick={handleSwapButton}
                            className="h-8 px-3 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                            style={{
                              background: swapMode ? 'var(--cta-bg)' : 'var(--surface-muted)',
                              color: swapMode ? 'var(--cta-text)' : 'var(--text)',
                              border: '1px solid var(--border-strong)',
                            }}
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            {snapshot.connectedCount === 2 ? 'Swap 2 Phones' : swapMode ? 'Cancel Swap' : 'Swap Phones'}
                          </button>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void refresh()}
                      className="h-8 px-3 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      style={{ background: 'var(--surface-muted)', border: '1px solid var(--border-strong)' }}
                    >
                      <RefreshCw className="w-3 h-3" />
                      Refresh
                    </button>
                  </div>
                </div>

                {staleSlots.length > 0 && (
                  <div
                    role="status"
                    className="rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px]"
                    style={{ background: 'var(--caution-soft)', color: 'var(--caution-ink)', border: '1px solid rgba(251,191,73,0.3)' }}
                  >
                    <span>
                      <strong>{staleSlots.map((s) => (s.markerId != null ? `#${s.markerId}` : s.slot)).join(', ')}</strong> detected physical movement — drag on the map below or Rescan with Camera.
                    </span>
                  </div>
                )}

                {swapMode && snapshot.connectedCount > 2 && (
                  <div
                    role="status"
                    className="rounded-xl px-3.5 py-2 text-[12px] font-medium"
                    style={{ background: 'var(--primary-soft)', color: 'var(--primary-ink)', border: '1px solid var(--primary)' }}
                  >
                    {swapFirstPid
                      ? 'Now click the 2nd phone on the stage map below to swap their positions.'
                      : 'Click the 1st phone on the stage map below to swap.'}
                  </div>
                )}

                {pendingPositions && !draggingPid && (
                  <div
                    className="rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]"
                    style={{ background: 'var(--primary-soft)', border: '1px solid var(--primary)' }}
                  >
                    <span className="font-semibold" style={{ color: 'var(--primary-ink)' }}>
                      Unsaved position changes — click Apply to push Map v{snapshot.mapVersion + 1} to phones.
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={savingPositions}
                        onClick={() => {
                          pendingPositionsRef.current = null;
                          setPendingPositions(null);
                        }}
                        className="h-8 px-3 rounded-full text-[11px] font-semibold cursor-pointer"
                        style={{ background: 'var(--surface)', border: '1px solid var(--border-strong)' }}
                      >
                        Discard
                      </button>
                      <button
                        type="button"
                        disabled={savingPositions}
                        onClick={() => void handleSaveManualPositions()}
                        className="h-8 px-3.5 rounded-full text-[11px] font-bold text-white cursor-pointer"
                        style={{ background: '#16A34A' }}
                      >
                        {savingPositions ? 'Saving…' : `Apply Map v${snapshot.mapVersion + 1}`}
                      </button>
                    </div>
                  </div>
                )}

                <div
                  ref={canvasRef}
                  className="relative w-full aspect-[16/10] rounded-[16px] overflow-hidden select-none touch-none"
                  style={{ background: '#09132B', border: '1px solid rgba(255,255,255,0.12)' }}
                >
                  <StageColorBackdrop
                    effect={selectedEffect}
                    palette={selectedEffect === 'SOLID' ? [palB] : [palA, palB, palC]}
                    speedHz={speedHz}
                    directionDeg={directionDeg}
                    maxBrightness={maxBrightness}
                    nowMs={isLive ? estNow : nowMs}
                    manifest={snapshot.manifest}
                    isLive={isLive}
                  />

                  <span className="absolute top-2 left-2.5 text-[10px] font-mono text-white/55 pointer-events-none">
                    Origin (0, 0)
                  </span>

                  {snapshot.connectedCount === 0 && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-4 text-center">
                      <p className="text-[13px] font-medium px-4 py-2 rounded-full bg-black/60 text-white/85">
                        0 phones joined — scan the Join QR on your phones to register them at (0, 0)
                      </p>
                    </div>
                  )}

                  {(() => {
                    const joinedList = snapshot.slots.filter((s) => s.occupied && s.connected);
                    let originIndex = 0;
                    return joinedList.map((s) => {
                      const edited = s.participantId && pendingPositions ? pendingPositions[s.participantId] : null;
                      const draft = !edited && s.participantId ? validDraftMap?.participants[s.participantId] : null;
                      const { u, v } = edited ?? draft ?? s;
                      const atOrigin = u <= 0.01 && v <= 0.01;
                      const staggerIdx = atOrigin ? originIndex++ : 0;
                      const color = draft
                        ? '#B45309'
                        : isLive && snapshot.manifest
                          ? evaluateShowManifestAtTime(snapshot.manifest, u, v, estNow).hex
                          : rgbToHex(
                              evaluateEffectColor(
                                {
                                  id: 'stage_preview',
                                  effect: selectedEffect,
                                  offsetMs: 0,
                                  durationMs: durationSec * 1000,
                                  transitionInMs: 0,
                                  palette: selectedEffect === 'SOLID' ? [palB] : [palA, palB, palC],
                                  parameters: {
                                    speedHz,
                                    directionDeg,
                                    originU: 0.5,
                                    originV: 0.5,
                                    seed: 2027,
                                    ...(selectedEffect === 'COUNTDOWN' ? { countdownFrom: 5 } : {}),
                                  },
                                },
                                u,
                                v,
                                nowMs % 60_000,
                                { safetyProfile: { maxBrightness, maxTransitionHz: 1.5, reducedMotion: false } },
                              ),
                            );
                      const canDrag = Boolean(s.participantId);
                      const isDraggingThis = draggingPid !== null && draggingPid === s.participantId;
                      const visLeftPct = Math.min(93, Math.max(7, u * 100 + (atOrigin ? staggerIdx * 9 : 0)));
                      const visTopPct = Math.min(89, Math.max(11, v * 100));

                      const isSwapSource = swapMode && swapFirstPid === s.participantId;
                      return (
                        <div
                          key={s.slot}
                          onPointerDown={
                            canDrag && s.participantId
                              ? (e) => {
                                  if (swapMode) {
                                    e.preventDefault();
                                    if (!swapFirstPid) {
                                      setSwapFirstPid(s.participantId);
                                    } else if (swapFirstPid !== s.participantId) {
                                      void executeSwapPair(swapFirstPid, s.participantId!);
                                    } else {
                                      setSwapFirstPid(null);
                                    }
                                    return;
                                  }
                                  e.preventDefault();
                                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                                  setDraggingPid(s.participantId);
                                  updateDraggedPosition(e.clientX, e.clientY, s.participantId!);
                                }
                              : undefined
                          }
                          onPointerMove={
                            isDraggingThis && s.participantId
                              ? (e) => updateDraggedPosition(e.clientX, e.clientY, s.participantId!)
                              : undefined
                          }
                          onPointerUp={
                            isDraggingThis
                              ? () => {
                                  setDraggingPid(null);
                                  if (autoApplyDrag && pendingPositionsRef.current) {
                                    void handleSaveManualPositions(pendingPositionsRef.current);
                                  }
                                }
                              : undefined
                          }
                          onPointerCancel={() => setDraggingPid(null)}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1 ${
                            isDraggingThis ? 'z-20 scale-110' : 'transition-[left,top,transform] duration-200 ease-out'
                          } ${canDrag ? (swapMode ? 'cursor-pointer' : isDraggingThis ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
                          style={{
                            left: `${visLeftPct}%`,
                            top: `${visTopPct}%`,
                          }}
                        >
                          <div
                            className="w-13 h-13 rounded-2xl flex flex-col items-center justify-center text-white text-[11px] font-bold shadow-lg"
                            style={{
                              background: color,
                              border: isSwapSource
                                ? '3px solid #22C55E'
                                : edited
                                  ? '2px solid #60A5FA'
                                  : s.positionStale
                                    ? '2px solid #F59E0B'
                                    : '2px solid rgba(255,255,255,0.95)',
                            }}
                          >
                            <span>{s.markerId != null ? `#${s.markerId}` : s.slot}</span>
                            <span className="text-[9px] opacity-90 truncate max-w-[46px]">
                              {s.displayName || (atOrigin ? '0,0' : s.slot)}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/75 text-white/95 whitespace-nowrap">
                            {`${u.toFixed(2)}, ${v.toFixed(2)}${s.positionStale ? ' !' : s.ready ? ' ✓' : ''}`}
                          </span>
                        </div>
                      );
                    });
                  })()}
                </div>

                {/* Connected Devices Strip (ONLY actually joined & online phones) */}
                {snapshot.connectedCount > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                    {snapshot.slots
                      .filter((s) => s.occupied && s.connected)
                      .map((s) => {
                        const edited = s.participantId && pendingPositions ? pendingPositions[s.participantId] : null;
                        const displayU = edited?.u ?? s.u;
                        const displayV = edited?.v ?? s.v;
                        const sourceBadge =
                          s.mappingSource === 'OPTICAL_PHONE_CAMERA'
                            ? 'ArUco Scan'
                            : s.mappingSource === 'STEP_IMU_TRACKED'
                              ? 'Step Tracked'
                              : s.mappingSource === 'GEO_RELATIVE'
                                ? 'GPS Tracked'
                                : s.mappingSource === 'WEB_SENSOR_TRACKED'
                                  ? 'Motion Tracked'
                                  : s.mappingSource === 'ARCORE_VIO'
                                    ? 'AR Tracked'
                                    : s.mappingSource === 'MANUAL_LIVE'
                                      ? 'Live Moved'
                                      : s.mappingSource === 'MANUAL_GRID'
                                        ? 'Controller Map'
                                        : 'Origin (0, 0)';
                        const previewHex =
                          isLive && snapshot.manifest
                            ? evaluateShowManifestAtTime(snapshot.manifest, displayU, displayV, estNow).hex
                            : rgbToHex(
                                evaluateEffectColor(
                                  {
                                    id: 'card_preview',
                                    effect: selectedEffect,
                                    offsetMs: 0,
                                    durationMs: durationSec * 1000,
                                    transitionInMs: 0,
                                    palette: selectedEffect === 'SOLID' ? [palB] : [palA, palB, palC],
                                    parameters: { speedHz, directionDeg, originU: 0.5, originV: 0.5, seed: 2027 },
                                  },
                                  displayU,
                                  displayV,
                                  nowMs % 60_000,
                                  { safetyProfile: { maxBrightness, maxTransitionHz: 1.5, reducedMotion: false } },
                                ),
                              );
                        return (
                          <div
                            key={s.slot}
                            className="rounded-xl p-2.5 space-y-1"
                            style={{
                              background: 'var(--surface-muted)',
                              border: s.positionStale ? '1px solid #F59E0B' : '1px solid var(--border-strong)',
                            }}
                          >
                            <div className="flex items-center justify-between font-bold">
                              <span className="flex items-center gap-1.5">
                                <span
                                  className="w-3 h-3 rounded-full border border-white/60 inline-block shrink-0"
                                  style={{ background: previewHex }}
                                />
                                {s.displayName ? `${s.displayName} · #${s.markerId ?? s.slot}` : `Phone #${s.markerId ?? s.slot}`}
                              </span>
                              {s.positionStale ? (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">MOVED</span>
                              ) : (
                                s.ready && <CheckCircle2 className="w-3.5 h-3.5 text-[#3CDCA8]" />
                              )}
                            </div>
                            <p style={{ color: 'var(--text-secondary)' }}>
                              {s.positionStale ? 'Moved — Drag or Rescan' : s.ready ? 'Ready ACK' : s.connected ? 'Connected' : 'Offline / Stale'}
                            </p>
                            <p className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                              ({displayU.toFixed(2)}, {displayV.toFixed(2)}) · {sourceBadge}
                              {s.syncUncertaintyMs != null ? ` · ±${Math.round(s.syncUncertaintyMs)}ms` : ''}
                            </p>
                            {venue && !s.connected && !isLive && (
                              <button className="underline text-orange-300 cursor-pointer" onClick={() => void releaseStaleSlot(s)}>
                                Release slot
                              </button>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}
              </section>

              {/* Colors & Lighting Look Card */}
              <section className="cc-panel p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-[17px] font-bold flex items-center gap-2">
                    <Palette className="w-4 h-4" style={{ color: 'var(--primary)' }} />
                    Colors &amp; Lighting Look
                  </h2>
                  {isLive ? (
                    <button
                      type="button"
                      disabled={applyingLiveStyle}
                      onClick={() => void handleApplyStyleLive()}
                      className="h-8 px-3.5 rounded-full text-[11px] font-bold text-white cursor-pointer"
                      style={{ background: 'var(--brand-gradient)' }}
                    >
                      {applyingLiveStyle ? 'Pushing…' : 'Push Style to Live Phones'}
                    </button>
                  ) : (
                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Sent to phones on Prepare Show
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PRESET_OPTIONS.map((p) => {
                    const active = selectedEffect === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={snapshot.showStatus === 'PREPARED' || applyingLiveStyle}
                        onClick={() => {
                          setSelectedEffect(p.id);
                          if (isLive) void handleApplyStyleLive(p.id, [palA, palB, palC]);
                        }}
                        className="h-8 px-3 rounded-full text-[12px] font-semibold cursor-pointer transition-colors"
                        style={{
                          background: active ? 'var(--cta-bg)' : 'var(--bg)',
                          color: active ? 'var(--cta-text)' : 'var(--text-secondary)',
                          border: active ? '1px solid transparent' : '1px solid var(--border)',
                        }}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {[
                    { label: 'Color 1', val: palA, set: setPalA },
                    { label: 'Color 2', val: palB, set: setPalB },
                    { label: 'Color 3', val: palC, set: setPalC },
                  ].map(({ label, val, set }) => (
                    <label
                      key={label}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-[10px] text-[12px] cursor-pointer"
                      style={{ background: 'var(--bg)', border: '1px solid var(--border-strong)' }}
                    >
                      <input
                        type="color"
                        value={val}
                        disabled={snapshot.showStatus === 'PREPARED' || applyingLiveStyle}
                        onChange={(e) => set(e.target.value)}
                        className="w-5 h-5 rounded border-0 p-0 bg-transparent cursor-pointer"
                      />
                      <span className="text-[11px] font-mono" style={{ color: 'var(--text-secondary)' }}>
                        {val.toUpperCase()}
                      </span>
                    </label>
                  ))}

                  {QUICK_PALETTES.map((qp) => (
                    <button
                      key={qp.name}
                      type="button"
                      disabled={snapshot.showStatus === 'PREPARED' || applyingLiveStyle}
                      onClick={() => {
                        setPalA(qp.colors[0]);
                        setPalB(qp.colors[1]);
                        setPalC(qp.colors[2]);
                        if (isLive) void handleApplyStyleLive(selectedEffect, qp.colors);
                      }}
                      className="flex items-center gap-1.5 h-8 px-2.5 rounded-full text-[11px] font-medium cursor-pointer"
                      style={{ background: 'var(--surface-muted)', border: '1px solid var(--border)' }}
                    >
                      <span className="flex -space-x-1">
                        {qp.colors.map((cHex) => (
                          <span key={cHex} className="w-2.5 h-2.5 rounded-full border border-black/30" style={{ background: cHex }} />
                        ))}
                      </span>
                      <span style={{ color: 'var(--text-secondary)' }}>{qp.name}</span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
                  <label className="space-y-1">
                    <span className="flex justify-between" style={{ color: 'var(--text-muted)' }}>
                      <span>Speed</span>
                      <span className="font-mono">{speedHz.toFixed(2)} Hz</span>
                    </span>
                    <input
                      type="range"
                      min={0.05}
                      max={1.5}
                      step={0.05}
                      value={speedHz}
                      disabled={snapshot.showStatus === 'PREPARED'}
                      onChange={(e) => setSpeedHz(Number(e.target.value))}
                      className="w-full accent-[#FF6B52]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="flex justify-between" style={{ color: 'var(--text-muted)' }}>
                      <span>Brightness</span>
                      <span className="font-mono">{Math.round(maxBrightness * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={0.2}
                      max={1.0}
                      step={0.05}
                      value={maxBrightness}
                      disabled={snapshot.showStatus === 'PREPARED'}
                      onChange={(e) => setMaxBrightness(Number(e.target.value))}
                      className="w-full accent-[#FF6B52]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span style={{ color: 'var(--text-muted)' }}>Direction</span>
                    <select
                      value={directionDeg}
                      disabled={snapshot.showStatus === 'PREPARED'}
                      onChange={(e) => setDirectionDeg(Number(e.target.value))}
                      className="w-full h-8 px-2 rounded-lg text-[11px]"
                      style={{ background: 'var(--bg)', border: '1px solid var(--border-strong)', color: 'var(--text)' }}
                    >
                      <option value={0}>Left → Right (0°)</option>
                      <option value={35}>Diagonal (35°)</option>
                      <option value={90}>Top → Bottom (90°)</option>
                      <option value={180}>Right → Left (180°)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span style={{ color: 'var(--text-muted)' }}>Duration</span>
                    <select
                      value={durationSec}
                      disabled={snapshot.showStatus === 'PREPARED'}
                      onChange={(e) => setDurationSec(Number(e.target.value))}
                      className="w-full h-8 px-2 rounded-lg text-[11px]"
                      style={{ background: 'var(--bg)', border: '1px solid var(--border-strong)', color: 'var(--text)' }}
                    >
                      <option value={15}>15 sec</option>
                      <option value={30}>30 sec</option>
                      <option value={60}>60 sec</option>
                      <option value={120}>2 min</option>
                      <option value={180}>3 min</option>
                      <option value={300}>5 min</option>
                    </select>
                  </label>
                </div>
              </section>

              {/* Show Controls & Optical Scanner Section */}
              <section className="cc-panel p-5 space-y-4">
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={!snapshot.connectedCount || !!pollError || snapshot.showStatus === 'PREPARED'}
                    onClick={() => void handleOpenScannerPairing()}
                    className="h-11 px-4 rounded-full text-[13px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    style={{ background: 'var(--surface-muted)', border: '1px solid var(--border-strong)' }}
                  >
                    <Camera className="w-4 h-4" />
                    {validDraftMap ? 'Rescan Camera Map' : 'Pair Camera Scanner'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={autoApproveCamera}
                    onClick={() => {
                      const next = !autoApproveCamera;
                      setAutoApproveCamera(next);
                      if (!next) setAutoApprovedNotice(null);
                    }}
                    className="h-11 px-3.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    style={{
                      background: autoApproveCamera ? 'var(--success-soft)' : 'var(--surface-muted)',
                      border: '1px solid var(--border-strong)',
                      color: autoApproveCamera ? 'var(--success-ink)' : 'var(--text-secondary)',
                    }}
                  >
                    Auto-Approve Scan: {autoApproveCamera ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    disabled={isLive || !snapshot.connectedCount || !!pollError || snapshot.eventStatus !== 'OPEN' || !!validDraftMap || !!pendingPositions || snapshot.showStatus === 'PREPARED'}
                    onClick={() => void handlePrepare()}
                    className="h-11 px-5 rounded-full text-[13px] font-bold cursor-pointer"
                    style={{ background: 'var(--cta-bg)', color: 'var(--cta-text)' }}
                  >
                    Prepare Show
                  </button>
                  <button
                    type="button"
                    disabled={snapshot.showStatus !== 'PREPARED' || !snapshot.connectedCount || snapshot.slots.some((slot) => slot.connected && !slot.ready) || !!pollError}
                    onClick={() => void handleCommit()}
                    className="h-11 px-5 rounded-full text-[13px] font-bold text-white flex items-center gap-1.5 cursor-pointer"
                    style={{ background: 'var(--brand-gradient)' }}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Start Show (+3s)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStop()}
                    className="h-11 px-5 rounded-full text-[13px] font-bold text-white flex items-center gap-1.5 cursor-pointer"
                    style={{ background: 'var(--error-solid)' }}
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Stop All
                  </button>
                </div>

                <p className="text-[12px]" style={{ color: 'var(--text-muted)' }} role="status">
                  {snapshot.connectedCount === 0
                    ? 'Join at least 1 real phone using the QR on the right to enable camera pairing and Prepare Show.'
                    : pendingPositions
                      ? 'Apply or discard your dragged phone positions on the map above before preparing the show.'
                      : validDraftMap
                        ? 'Scanned positions ready in amber — approve the map below before preparing the show.'
                        : snapshot.showStatus === 'PREPARED'
                          ? snapshot.slots.some((s) => s.connected && !s.ready)
                            ? 'Waiting for connected phones to acknowledge READY (start within 25s)...'
                            : 'All connected phones are READY. Click Start Show (+3s)!'
                          : isLive
                            ? autoApprovedNotice ?? 'Show is currently running live on connected phones.'
                            : autoApprovedNotice ?? 'Drag phones on the stage map, pair camera scanner, or click Prepare Show.'}
                </p>

                {(cameraPairing || validDraftMap) && (
                  <div
                    className="rounded-[16px] p-4 space-y-3"
                    style={{ background: 'var(--surface-muted)', border: '1px solid var(--border-strong)' }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--primary-ink)' }}>
                          Camera Optical Mapping
                        </p>
                        <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                          {validDraftMap
                            ? `Draft scan received: ${validDraftMap.acceptedCount}/${validDraftMap.expectedCount} markers verified.`
                            : 'Open Scanner → Scan Controller Pairing QR on the organizer phone.'}
                        </p>
                        {validDraftMap && validDraftMap.warnings.length > 0 && (
                          <p className="text-[11px] mt-1" style={{ color: 'var(--caution-ink)' }}>
                            {validDraftMap.warnings.join(' · ')}
                          </p>
                        )}
                      </div>
                      {validDraftMap && (
                        <button
                          type="button"
                          disabled={!validDraftMap.acceptedCount || snapshot.showStatus === 'PREPARED'}
                          onClick={() => void handleApproveDraftMap()}
                          className="h-9 px-4 rounded-full text-[12px] font-bold text-white cursor-pointer"
                          style={{ background: '#16A34A' }}
                        >
                          {isLive ? `Apply Live Map v${snapshot.mapVersion + 1}` : `Approve Map v${snapshot.mapVersion + 1}`}
                        </button>
                      )}
                    </div>
                    {cameraPairing && !validDraftMap && (
                      <div ref={pairingBox} className="flex flex-col items-center gap-3 pt-1">
                        <div className="p-3 bg-white rounded-xl">
                          <QRCodeSVG value={cameraPairing.pairingPayload} size={android ? 240 : 180} level="M" />
                        </div>
                        <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Single-use pairing QR · expires at {new Date(cameraPairing.expiresAtMs).toLocaleTimeString()}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>

            {/* RIGHT COLUMN: Public Join QR + Event Metadata */}
            <aside className="space-y-5">
              <section className="cc-panel p-5 flex flex-col items-center text-center gap-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em]" style={{ color: 'var(--primary-ink)' }}>
                  Attendee Join QR
                </p>

                <div className="flex gap-1 rounded-full p-1 text-[12px]" style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}>
                  {['Android app', 'Phone browser'].map((name, i) => (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={android === (i === 0)}
                      className="px-3 py-1.5 rounded-full cursor-pointer font-semibold"
                      style={{
                        background: android === (i === 0) ? 'var(--cta-bg)' : 'transparent',
                        color: android === (i === 0) ? 'var(--cta-text)' : 'var(--text-secondary)',
                      }}
                      onClick={() => {
                        if (android !== (i === 0)) setCameraPairing(null);
                        setAndroid(i === 0);
                      }}
                    >
                      {name}
                    </button>
                  ))}
                </div>

                <div className="p-3.5 bg-white rounded-2xl">
                  <QRCodeSVG value={savedQrPayload} size={220} level="M" />
                </div>

                <div>
                  <p className="font-display text-[28px] font-bold tracking-[0.16em]">{snapshot.joinCode}</p>
                  <p className="text-[12px] mt-1" style={{ color: 'var(--text-muted)' }}>
                    {!android
                      ? 'Scan with your phone camera app to open in browser'
                      : 'Scan in OptiCrowd mobile app → Join → Scan QR'}
                  </p>
                </div>

                {!android && (
                  <div className="w-full space-y-2 text-left">
                    {!venue && (
                      <label className="venue-field">
                        Attendee Web URL (use LAN IP for phones)
                        <input
                          type="url"
                          value={attendeeOrigin}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAttendeeOrigin(val);
                            try {
                              localStorage.setItem(ATTENDEE_ORIGIN_STORAGE_KEY, val);
                            } catch {
                              // Ignore storage failures
                            }
                          }}
                          placeholder="http://192.168.1.50:5174"
                        />
                      </label>
                    )}
                    <a className="block text-center text-[11px] underline break-all" target="_blank" rel="noreferrer" href={savedQrPayload}>
                      {savedQrPayload}
                    </a>
                  </div>
                )}
              </section>

              <section className="cc-panel p-5 space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em]" style={{ color: 'var(--text-muted)' }}>
                  Event Settings
                </p>
                <div className="grid grid-cols-[1fr_auto] gap-2.5">
                  <label className="venue-field">
                    Join Code
                    <input
                      type="text"
                      value={draftCode}
                      onChange={(e) => setDraftCode(e.target.value.toUpperCase())}
                      className="font-mono font-bold uppercase"
                    />
                  </label>
                  <label className="venue-field">
                    Status
                    <select
                      value={draftStatus}
                      onChange={(e) => setDraftStatus(e.target.value as 'OPEN' | 'CLOSED')}
                      className="h-[46px] px-3 rounded-[12px] text-[13px] font-semibold"
                      style={{ background: 'var(--bg)', border: '1px solid var(--border-strong)', color: 'var(--text)' }}
                    >
                      <option value="OPEN">OPEN</option>
                      <option value="CLOSED">CLOSED</option>
                    </select>
                  </label>
                </div>
                <label className="venue-field">
                  Event Name
                  <input type="text" value={draftName} onChange={(e) => setDraftName(e.target.value)} />
                </label>
                <label className="venue-field">
                  Venue
                  <input type="text" value={draftVenue} onChange={(e) => setDraftVenue(e.target.value)} />
                </label>
                <button
                  type="button"
                  disabled={isLive || !hasUnsavedEventEdits}
                  onClick={() => void handleSaveEvent()}
                  className="w-full h-10 rounded-[12px] text-[12px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{ background: 'var(--cta-bg)', color: 'var(--cta-text)' }}
                >
                  <Save className="w-3.5 h-3.5" />
                  {hasUnsavedEventEdits ? 'Save & Update QR' : 'Event Saved'}
                </button>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
};
