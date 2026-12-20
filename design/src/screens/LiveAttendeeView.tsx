import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BatteryCharging,
  ChevronDown,
  ChevronUp,
  LocateFixed,
  LogOut,
  Navigation,
  RefreshCw,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import {
  DEFAULT_AWS_DEV_CONFIG,
  NEUTRAL_HEX,
  PlaybackAuthorityGuard,
  computeFullJitterBackoffMs,
  estimateServerTimeMs,
  evaluateEffectColor,
  evaluateShowManifestAtTime,
  getAruco4x4Grid,
  rgbToHex,
  type ClockSyncEstimate,
  type CognitoAuthSession,
} from '../../../Core/src/index.ts';
import {
  fetchUserMe,
  userCognitoAuth,
  type UserJoinedEventSummary,
} from '../core/userAuth';
import {
  LiveApiError,
  fetchLiveSnapshot,
  leaveLiveEvent,
  resolveAndJoinEvent,
  sendLivePoseUpdate,
  sendLiveReadyAck,
  syncServerClock,
  type LiveEventSnapshot,
  type LiveSession,
} from '../core/liveSyncClient';
import {
  clampStageCoord,
  createStepDetectorState,
  extractCompassHeadingDeg,
  geoDeltaToUvDelta,
  processMotionSampleForStep,
  requestMotionSensorsPermission,
  resolveRelativeAnchor,
  stepHeadingToUvDelta,
} from '../core/movementTracker';

interface Props {
  initialCode?: string;
  initialApiBase?: string;
  onExitToDemo?: () => void;
}

type LivePhase = 'join' | 'joining' | 'connected' | 'exited';

const DEFAULT_API_BASE =
  (import.meta.env.VITE_OPTICROWD_SYNC_URL as string | undefined) ||
  DEFAULT_AWS_DEV_CONFIG.httpApiBaseUrl;

export const LiveAttendeeView: React.FC<Props> = ({
  initialCode = '2027',
  initialApiBase = DEFAULT_API_BASE,
  onExitToDemo,
}) => {
  const [apiBase, setApiBase] = useState(initialApiBase);
  const [codeInput, setCodeInput] = useState(initialCode);
  const [phase, setPhase] = useState<LivePhase>('join');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [session, setSession] = useState<LiveSession | null>(null);
  const [snapshot, setSnapshot] = useState<LiveEventSnapshot | null>(null);
  const [clockSync, setClockSync] = useState<ClockSyncEstimate | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [hiddenPause, setHiddenPause] = useState(() => document.hidden);
  const [lastPollOkAtMs, setLastPollOkAtMs] = useState<number>(0);
  const [pollError, setPollError] = useState<string | null>(null);
  const [nowMono, setNowMono] = useState(() => performance.now());
  const [lowPower, setLowPower] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [showMarkerFullscreen, setShowMarkerFullscreen] = useState(false);
  const [localPos, setLocalPos] = useState<{ u: number; v: number; updatedAtMs: number; source: string } | null>(null);
  const [trackingEnabled, setTrackingEnabled] = useState(true);
  const [sensorPermissionNeeded, setSensorPermissionNeeded] = useState(() => {
    const dm = typeof window !== 'undefined'
      ? (window.DeviceMotionEvent as (typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> }) | undefined)
      : undefined;
    return Boolean(dm && typeof dm.requestPermission === 'function');
  });
  const [trackingModeLabel, setTrackingModeLabel] = useState<string>('Motion & GPS ready');
  const [stepCount, setStepCount] = useState(0);

  // Real Cognito user account state
  const [userSession, setUserSession] = useState<CognitoAuthSession | null>(() => userCognitoAuth.loadSession());
  const [userJoinedEvents, setUserJoinedEvents] = useState<readonly UserJoinedEventSummary[]>([]);
  const [showAuthCard, setShowAuthCard] = useState(false);
  const [authTab, setAuthTab] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authVerifyEmail, setAuthVerifyEmail] = useState<string | null>(null);
  const [authCode, setAuthCode] = useState('');
  const [authResetStage, setAuthResetStage] = useState<'email' | 'code'>('email');
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (!userSession || !apiBase.trim() || apiBase.startsWith('/api')) {
      setUserJoinedEvents([]);
      return;
    }
    let cancelled = false;
    void fetchUserMe(apiBase, userSession)
      .then(({ me, session: refreshed }) => {
        if (cancelled) return;
        if (refreshed.idToken !== userSession.idToken) setUserSession(refreshed);
        setUserJoinedEvents(me.joinedEvents);
      })
      .catch(() => {
        // Offline or expired token handled when joining
      });
    return () => {
      cancelled = true;
    };
  }, [userSession, apiBase]);

  const guardRef = useRef<PlaybackAuthorityGuard>(new PlaybackAuthorityGuard());
  const ackedKeyRef = useRef<string>('');
  const localExitedRef = useRef<boolean>(false);
  const failAttemptRef = useRef<number>(0);
  const autoJoinedRef = useRef<boolean>(false);
  const localPosRef = useRef<{ u: number; v: number; updatedAtMs: number; source: string } | null>(null);
  const poseSeqRef = useRef<number>(0);
  const lastPoseSentAtRef = useRef<number>(0);
  const poseTimerRef = useRef<number | null>(null);
  const lastServerOverrideAtRef = useRef<number>(0);
  const geoAnchorRef = useRef<{ lat0: number; lon0: number; baseU: number; baseV: number } | null>(null);
  const headingRef = useRef<{ initial: number | null; current: number | null }>({ initial: null, current: null });
  const stepDetectorRef = useRef(createStepDetectorState());
  const sessionRef = useRef<LiveSession | null>(null);
  sessionRef.current = session;
  const snapshotRef = useRef<LiveEventSnapshot | null>(null);
  snapshotRef.current = snapshot;

  const applyServerSnapshot = useCallback(
    async (activeSession: LiveSession, snap: LiveEventSnapshot, sync: ClockSyncEstimate | null) => {
      if (localExitedRef.current) return;
      const guard = guardRef.current;
      const estNow = sync?.valid ? estimateServerTimeMs(sync, performance.now()) : snap.serverNowMs;

      if (snap.showStatus === 'STOPPED') {
        guard.applyCommand({ t: 'STOP', v: 1, e: snap.authorityEpoch, x: 1 }, estNow);
      } else if (snap.showStatus === 'PREPARED' && snap.preparedExpiresAtMs !== null) {
        guard.applyCommand(
          {
            t: 'PREPARE',
            v: 1,
            e: snap.authorityEpoch,
            s: snap.showVersion,
            m: snap.mapVersion,
            u: `live/${snap.eventId}/${snap.showVersion}`,
            h: `v${snap.showVersion}`,
            l: snap.preparedExpiresAtMs,
          },
          estNow,
        );
        const key = `${snap.authorityEpoch}:${snap.showVersion}:${snap.mapVersion}`;
        if (sync?.valid && ackedKeyRef.current !== key) {
          ackedKeyRef.current = key;
          void sendLiveReadyAck(
            activeSession,
            snap.authorityEpoch,
            snap.showVersion,
            snap.mapVersion,
            sync?.uncertaintyMs ?? 0,
          ).catch(() => {
            ackedKeyRef.current = '';
          });
        }
      } else if (
        (snap.showStatus === 'COMMITTED' || snap.showStatus === 'PLAYING') &&
        snap.startAtMs !== null &&
        snap.leaseUntilMs !== null
      ) {
        const gState = guard.getState();
        // Stage prepare first if joining mid-show (late join / reconnect)
        if (gState.authorityEpoch < snap.authorityEpoch || gState.committedShowVersion !== snap.showVersion) {
          guard.applyCommand(
            {
              t: 'PREPARE',
              v: 1,
              e: snap.authorityEpoch,
              s: snap.showVersion,
              m: snap.mapVersion,
              u: `live/${snap.eventId}/${snap.showVersion}`,
              h: `v${snap.showVersion}`,
              l: snap.leaseUntilMs,
            },
            estNow,
          );
          guard.applyCommand(
            {
              t: 'COMMIT',
              v: 1,
              e: snap.authorityEpoch,
              s: snap.showVersion,
              ts: snap.startAtMs,
              l: snap.leaseUntilMs,
            },
            estNow,
          );
          const key = `${snap.authorityEpoch}:${snap.showVersion}:${snap.mapVersion}`;
          if (sync?.valid && ackedKeyRef.current !== key) {
            ackedKeyRef.current = key;
            void sendLiveReadyAck(
              activeSession,
              snap.authorityEpoch,
              snap.showVersion,
              snap.mapVersion,
              sync?.uncertaintyMs ?? 0,
            ).catch(() => {
              ackedKeyRef.current = '';
            });
          }
        } else if (gState.committedShowVersion === snap.showVersion && gState.leaseUntilMs !== snap.leaseUntilMs) {
          // Server-authorized lease extension ONLY — client NEVER renews its own live lease!
          guard.applyCommand(
            {
              t: 'RENEW',
              v: 1,
              e: snap.authorityEpoch,
              s: snap.showVersion,
              l: snap.leaseUntilMs,
            },
            estNow,
          );
        }
      } else if (snap.showStatus === 'EXPIRED' || snap.showStatus === 'COMPLETED') {
        guard.applyCommand({ t: 'STOP', v: 1, e: snap.authorityEpoch, x: 1 }, estNow);
      }

      setSnapshot(snap);
      const mySlot = snap.slots.find((s) => s.slot === activeSession.slot);
      if (
        mySlot?.positionUpdatedAtMs &&
        mySlot.positionUpdatedAtMs > lastServerOverrideAtRef.current &&
        (mySlot.mappingSource === 'MANUAL_GRID' ||
          mySlot.mappingSource === 'OPTICAL_PHONE_CAMERA' ||
          mySlot.mappingSource === 'ORIGIN_0_0')
      ) {
        lastServerOverrideAtRef.current = mySlot.positionUpdatedAtMs;
        geoAnchorRef.current = null;
        const synced = {
          u: mySlot.u,
          v: mySlot.v,
          updatedAtMs: Date.now(),
          source: mySlot.mappingSource,
        };
        localPosRef.current = synced;
        setLocalPos(synced);
      }
      setLastPollOkAtMs(performance.now());
      setPollError(null);
      failAttemptRef.current = 0;
    },
    [],
  );

  const flushPoseToServer = useCallback(
    async (u: number, v: number, source: string, motionState: 'STATIONARY' | 'TRANSLATING' = 'TRANSLATING') => {
      const activeSession = sessionRef.current;
      if (!activeSession || localExitedRef.current) return;
      lastPoseSentAtRef.current = Date.now();
      poseSeqRef.current += 1;
      try {
        const res = await sendLivePoseUpdate(activeSession, {
          seq: poseSeqRef.current,
          motionState,
          trackingState: 'normal',
          positionStale: false,
          u,
          v,
          mappingSource: source,
        });
        if (!localExitedRef.current) {
          setSnapshot(res.snapshot);
        }
      } catch {
        // Ignore transient network errors; next move or poll reconciles
      }
    },
    [],
  );

  const pushLocalPosition = useCallback(
    (rawU: number, rawV: number, source: string, motionState: 'STATIONARY' | 'TRANSLATING' = 'TRANSLATING') => {
      const nextU = clampStageCoord(rawU);
      const nextV = clampStageCoord(rawV);
      const next = { u: nextU, v: nextV, updatedAtMs: Date.now(), source };
      localPosRef.current = next;
      setLocalPos(next);

      const elapsed = Date.now() - lastPoseSentAtRef.current;
      if (poseTimerRef.current !== null) {
        window.clearTimeout(poseTimerRef.current);
        poseTimerRef.current = null;
      }
      if (elapsed >= 250) {
        void flushPoseToServer(nextU, nextV, source, motionState);
      } else {
        poseTimerRef.current = window.setTimeout(() => {
          poseTimerRef.current = null;
          const latest = localPosRef.current;
          if (latest) void flushPoseToServer(latest.u, latest.v, latest.source, motionState);
        }, Math.max(40, 250 - elapsed));
      }
    },
    [flushPoseToServer],
  );

  const nudgeByDelta = useCallback(
    (du: number, dv: number) => {
      const curSlot = snapshotRef.current?.slots.find((s) => s.slot === sessionRef.current?.slot);
      const curU = localPosRef.current?.u ?? curSlot?.u ?? sessionRef.current?.u ?? 0;
      const curV = localPosRef.current?.v ?? curSlot?.v ?? sessionRef.current?.v ?? 0;
      const curSource = localPosRef.current?.source ?? curSlot?.mappingSource;
      const anchor = resolveRelativeAnchor(curU, curV, curSource);
      pushLocalPosition(anchor.u + du, anchor.v + dv, 'MANUAL_LIVE', 'TRANSLATING');
    },
    [pushLocalPosition],
  );

  const recenterPosition = useCallback(() => {
    geoAnchorRef.current = null;
    headingRef.current.initial = headingRef.current.current;
    pushLocalPosition(0.5, 0.5, 'MANUAL_LIVE', 'STATIONARY');
  }, [pushLocalPosition]);

  const handleJoin = useCallback(async (e?: React.FormEvent, forceFresh = false) => {
    e?.preventDefault();
    if (!apiBase.trim()) {
      setErrorMsg('Live server URL is not configured. Set VITE_OPTICROWD_SYNC_URL or enter your organiser server URL.');
      setPhase('join');
      return;
    }
    setErrorMsg(null);
    setPollError(null);
    setPhase('joining');
    localExitedRef.current = false;
    ackedKeyRef.current = '';
    guardRef.current = new PlaybackAuthorityGuard();

    try {
      let authIdToken: string | null = null;
      let displayName: string | null = null;
      if (userSession && !apiBase.trim().startsWith('/api')) {
        try {
          const valid = await userCognitoAuth.ensureValidIdToken(userSession);
          authIdToken = valid.idToken;
          displayName = valid.session.displayName;
          if (valid.session.idToken !== userSession.idToken) {
            setUserSession(valid.session);
          }
        } catch {
          // If refresh fails, allow explicit sign-in or fallback cleanly
        }
      }
      const [{ session: nextSession, snapshot: firstSnap }, sync] = await Promise.all([
        resolveAndJoinEvent(apiBase, codeInput, !forceFresh, { authIdToken, displayName }),
        syncServerClock(apiBase, 5),
      ]);
      setSession(nextSession);
      const firstSlot = firstSnap.slots.find((s) => s.slot === nextSession.slot);
      const initPos = {
        u: firstSlot?.u ?? nextSession.u,
        v: firstSlot?.v ?? nextSession.v,
        updatedAtMs: Date.now(),
        source: firstSlot?.mappingSource ?? 'ORIGIN_0_0',
      };
      localPosRef.current = initPos;
      setLocalPos(initPos);
      geoAnchorRef.current = null;
      headingRef.current = { initial: null, current: null };
      poseSeqRef.current = 0;
      lastServerOverrideAtRef.current = firstSlot?.positionUpdatedAtMs ?? 0;
      setShowMarkerFullscreen(!onExitToDemo && firstSnap.showStatus === 'IDLE' && nextSession.markerId != null);
      setClockSync(sync);
      setHiddenPause(document.hidden);
      await applyServerSnapshot(nextSession, firstSnap, sync);
      setPhase('connected');
    } catch (err) {
      const msg =
        err instanceof LiveApiError
          ? err.message
          : 'Could not reach the live show server.';
      setErrorMsg(msg);
      setPhase('join');
    }
  }, [apiBase, codeInput, applyServerSnapshot, onExitToDemo, userSession]);

  const handleUserAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    setAuthBusy(true);
    try {
      if (authTab === 'signin') {
        const res = await userCognitoAuth.signIn(authEmail, authPassword);
        if (res.status === 'NEW_PASSWORD_REQUIRED') {
          throw new Error('Password reset required — switch to Reset tab.');
        }
        setUserSession(res.session);
        setAuthPassword('');
        setShowAuthCard(false);
        setAuthNotice(`Signed in as ${res.session.displayName}.`);
      } else if (authTab === 'signup') {
        const res = await userCognitoAuth.signUp(authEmail, authPassword, authName);
        if (res.userConfirmed) {
          const login = await userCognitoAuth.signIn(authEmail, authPassword);
          if (login.status === 'AUTHENTICATED') {
            setUserSession(login.session);
            setShowAuthCard(false);
          }
        } else {
          setAuthVerifyEmail(res.username);
          setAuthNotice(`Verification code sent to ${res.username}.`);
        }
      } else if (authResetStage === 'email') {
        await userCognitoAuth.forgotPassword(authEmail);
        setAuthResetStage('code');
        setAuthNotice(`Password reset code sent to ${authEmail.trim().toLowerCase()}.`);
      } else {
        await userCognitoAuth.confirmForgotPassword(authEmail, authCode, authPassword);
        setAuthTab('signin');
        setAuthResetStage('email');
        setAuthCode('');
        setAuthPassword('');
        setAuthNotice('Password reset! Sign in with your new password.');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Account action failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleUserConfirmCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authVerifyEmail) return;
    setAuthError(null);
    setAuthBusy(true);
    try {
      await userCognitoAuth.confirmSignUp(authVerifyEmail, authCode);
      const login = await userCognitoAuth.signIn(authVerifyEmail, authPassword);
      if (login.status === 'AUTHENTICATED') {
        setUserSession(login.session);
        setAuthVerifyEmail(null);
        setAuthCode('');
        setAuthPassword('');
        setShowAuthCard(false);
        setAuthNotice(`Email verified! Signed in as ${login.session.displayName}.`);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setAuthBusy(false);
    }
  };

  // Auto-join when opened from canonical QR URL (?mode=live&code=...) and server URL is configured
  useEffect(() => {
    if (autoJoinedRef.current) return;
    if (initialApiBase.trim() && initialCode.trim()) {
      autoJoinedRef.current = true;
      void handleJoin();
    }
  }, [initialApiBase, initialCode, handleJoin]);

  // Track browser connectivity & foreground visibility strictly
  useEffect(() => {
    const onOffline = () => setOnline(false);
    const onOnline = () => setOnline(true);
    const onVis = () => {
      if (document.hidden) {
        setHiddenPause(true);
      } else {
        // Returning from background requires fresh clock sync & snapshot before resuming
        setHiddenPause(true);
      }
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Live physical movement tracking: GPS relative displacement + IMU step/compass dead-reckoning
  useEffect(() => {
    if (phase !== 'connected' || !session || hiddenPause || !online || !trackingEnabled) return;
    let active = true;
    let geoWatchId: number | null = null;
    let hasGeoFix = false;
    let hasImuStep = false;

    const refreshModeLabel = () => {
      if (hasGeoFix && hasImuStep) setTrackingModeLabel('GPS + Step Tracking');
      else if (hasGeoFix) setTrackingModeLabel('GPS Location Live');
      else if (hasImuStep) setTrackingModeLabel('Step + Compass Live');
      else setTrackingModeLabel('Move phone or tap arrows');
    };

    const onOrientation = (ev: DeviceOrientationEvent) => {
      const h = extractCompassHeadingDeg(ev);
      if (h === null) return;
      if (headingRef.current.initial === null) {
        headingRef.current.initial = h;
      }
      headingRef.current.current = h;
    };

    const onMotion = (ev: DeviceMotionEvent) => {
      if (!active) return;
      const res = processMotionSampleForStep(stepDetectorRef.current, ev, performance.now());
      if (!res.stepDetected) return;
      hasImuStep = true;
      setStepCount((c) => c + 1);
      refreshModeLabel();

      const curSlot = snapshotRef.current?.slots.find((s) => s.slot === sessionRef.current?.slot);
      const curU = localPosRef.current?.u ?? curSlot?.u ?? 0;
      const curV = localPosRef.current?.v ?? curSlot?.v ?? 0;
      const curSrc = localPosRef.current?.source ?? curSlot?.mappingSource;
      const anchor = resolveRelativeAnchor(curU, curV, curSrc);
      const relHeading =
        headingRef.current.current !== null && headingRef.current.initial !== null
          ? headingRef.current.current - headingRef.current.initial
          : 0;
      const delta = stepHeadingToUvDelta(relHeading, 0.06);
      // Shift GPS anchor slightly if active so step and GPS stay coherent
      if (geoAnchorRef.current) {
        geoAnchorRef.current = {
          ...geoAnchorRef.current,
          baseU: clampStageCoord(geoAnchorRef.current.baseU + delta.u),
          baseV: clampStageCoord(geoAnchorRef.current.baseV + delta.v),
        };
      }
      pushLocalPosition(anchor.u + delta.u, anchor.v + delta.v, 'WEB_SENSOR_TRACKED', 'TRANSLATING');
    };

    if (!sensorPermissionNeeded && typeof window !== 'undefined') {
      window.addEventListener('deviceorientation', onOrientation);
      window.addEventListener('devicemotion', onMotion);
    }

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      geoWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (!active) return;
          if (typeof pos.coords.accuracy === 'number' && pos.coords.accuracy > 50) return;
          hasGeoFix = true;
          refreshModeLabel();

          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          if (!geoAnchorRef.current) {
            const curSlot = snapshotRef.current?.slots.find((s) => s.slot === sessionRef.current?.slot);
            const curU = localPosRef.current?.u ?? curSlot?.u ?? 0;
            const curV = localPosRef.current?.v ?? curSlot?.v ?? 0;
            const curSrc = localPosRef.current?.source ?? curSlot?.mappingSource;
            const anchor = resolveRelativeAnchor(curU, curV, curSrc);
            geoAnchorRef.current = { lat0: lat, lon0: lon, baseU: anchor.u, baseV: anchor.v };
            return;
          }

          const delta = geoDeltaToUvDelta(
            geoAnchorRef.current.lat0,
            geoAnchorRef.current.lon0,
            lat,
            lon,
            10,
          );
          const targetU = clampStageCoord(geoAnchorRef.current.baseU + delta.u);
          const targetV = clampStageCoord(geoAnchorRef.current.baseV + delta.v);
          const curU = localPosRef.current?.u ?? geoAnchorRef.current.baseU;
          const curV = localPosRef.current?.v ?? geoAnchorRef.current.baseV;
          if (Math.hypot(targetU - curU, targetV - curV) >= 0.015) {
            const smoothU = curU + (targetU - curU) * 0.55;
            const smoothV = curV + (targetV - curV) * 0.55;
            pushLocalPosition(smoothU, smoothV, 'GEO_RELATIVE', 'TRANSLATING');
          }
        },
        () => {
          // Geolocation denied/unavailable — IMU steps and manual controls remain active
        },
        { enableHighAccuracy: true, maximumAge: 500, timeout: 10_000 },
      );
    }

    return () => {
      active = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('deviceorientation', onOrientation);
        window.removeEventListener('devicemotion', onMotion);
      }
      if (geoWatchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchId);
      }
      if (poseTimerRef.current !== null) {
        window.clearTimeout(poseTimerRef.current);
        poseTimerRef.current = null;
      }
    };
  }, [phase, session, hiddenPause, online, trackingEnabled, sensorPermissionNeeded, pushLocalPosition]);

  // Foreground-only versioned snapshot polling (~450ms) with jittered backoff on errors
  useEffect(() => {
    if (phase !== 'connected' || !session || hiddenPause || !online) return;
    let cancelled = false;
    let timerId: number | null = null;

    const tick = async () => {
      if (cancelled || localExitedRef.current || document.hidden) return;
      try {
        const snap = await fetchLiveSnapshot(session);
        if (cancelled || localExitedRef.current) return;
        await applyServerSnapshot(session, snap, clockSync);
        timerId = window.setTimeout(() => void tick(), 450);
      } catch (err) {
        if (cancelled || localExitedRef.current) return;
        if (err instanceof LiveApiError && (err.status === 401 || err.status === 403)) {
          setPollError('Session ended on server. Please join again.');
          guardRef.current.triggerLocalExit();
          localExitedRef.current = true;
          setPhase('exited');
          return;
        }
        failAttemptRef.current = Math.min(failAttemptRef.current + 1, 12);
        const backoff = computeFullJitterBackoffMs(failAttemptRef.current, 400, 6_000);
        setPollError('Reconnecting to live server…');
        timerId = window.setTimeout(() => void tick(), Math.max(400, backoff));
      }
    };

    timerId = window.setTimeout(() => void tick(), 250);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [phase, session, hiddenPause, online, clockSync, applyServerSnapshot]);

  // Local Exit — instant, permanent until deliberate new join
  const handleExitShow = useCallback(async () => {
    localExitedRef.current = true;
    guardRef.current.triggerLocalExit();
    setPhase('exited');
    setSnapshot(null);
    if (session) {
      await leaveLiveEvent(session);
      setSession(null);
    }
  }, [session]);

  const handleResumeAfterBackground = useCallback(async () => {
    if (!session || !navigator.onLine) return;
    setPollError(null);
    try {
      const [sync, snap] = await Promise.all([
        syncServerClock(session.apiBase, 5),
        fetchLiveSnapshot(session),
      ]);
      setClockSync(sync);
      setHiddenPause(false);
      await applyServerSnapshot(session, snap, sync);
    } catch (err) {
      setPollError(err instanceof LiveApiError ? err.message : 'Unable to resync.');
    }
  }, [session, applyServerSnapshot]);

  // Monotonic render tick (slowed to 5 FPS in low-power / reduced-motion)
  useEffect(() => {
    if (phase !== 'connected' || hiddenPause || !online) return;
    const ms = lowPower || reducedMotion ? 200 : 40;
    const id = window.setInterval(() => setNowMono(performance.now()), ms);
    return () => window.clearInterval(id);
  }, [phase, hiddenPause, online, lowPower, reducedMotion]);

  // Wake Lock strictly during active live playback
  const estServerNow = clockSync?.valid
    ? estimateServerTimeMs(clockSync, nowMono)
    : snapshot?.serverNowMs ?? 0;

  const pollStale = lastPollOkAtMs === 0 || performance.now() - lastPollOkAtMs > 4_000;
  const gState = guardRef.current.getState();
  const leaseActive =
    phase === 'connected' &&
    !hiddenPause &&
    online &&
    !pollStale &&
    Boolean(clockSync?.valid) &&
    guardRef.current.isLeaseActive(estServerNow);

  const isPlayingLive =
    leaseActive &&
    snapshot?.manifest !== null &&
    snapshot !== null &&
    (snapshot.showStatus === 'COMMITTED' || snapshot.showStatus === 'PLAYING');

  // Use live tracked (u, v) immediately while syncing with authoritative snapshot
  const mySnapshotSlot = snapshot?.slots.find((s) => s.slot === session?.slot);
  const effectiveU = localPos?.u ?? mySnapshotSlot?.u ?? session?.u ?? 0;
  const effectiveV = localPos?.v ?? mySnapshotSlot?.v ?? session?.v ?? 0;

  const standbyPreviewHex = rgbToHex(
    evaluateEffectColor(
      snapshot?.manifest?.timeline[0] ?? {
        id: 'standby_zone_preview',
        effect: 'STAGE_ZONES',
        offsetMs: 0,
        durationMs: 60_000,
        transitionInMs: 0,
        palette: ['#0E2447', '#3B82F6', '#FF6848'],
        parameters: { speedHz: 0.25, directionDeg: 35, originU: 0.5, originV: 0.5, seed: 2027 },
      },
      effectiveU,
      effectiveV,
      0,
      { safetyProfile: snapshot?.manifest?.safetyProfile ?? { maxBrightness: 0.9, maxTransitionHz: 1.5, reducedMotion: false } },
    ),
  );

  const activeFrame =
    isPlayingLive && snapshot?.manifest && session
      ? evaluateShowManifestAtTime(
          {
            ...snapshot.manifest,
            leaseUntilMs: gState.leaseUntilMs ?? snapshot.manifest.leaseUntilMs,
            status: snapshot.showStatus,
          },
          effectiveU,
          effectiveV,
          estServerNow,
          {
            safetyProfile: lowPower
              ? { maxBrightness: 0.55, maxTransitionHz: 1.5, reducedMotion: true }
              : snapshot.manifest.safetyProfile,
            reducedMotion: reducedMotion || lowPower,
          },
        )
      : null;

  const showLiveColor = activeFrame !== null && (activeFrame.reason === 'PLAYING' || activeFrame.reason === 'REDUCED_MOTION');
  const countdownSec =
    isPlayingLive && snapshot?.startAtMs !== null && estServerNow < snapshot.startAtMs
      ? Math.max(1, Math.ceil((snapshot.startAtMs - estServerNow) / 1000))
      : null;

  useEffect(() => {
    if (!showLiveColor) return;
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
      .catch(() => {});
    return () => {
      cancelled = true;
      sentinel?.release().catch(() => {});
    };
  }, [showLiveColor]);

  // Keep hooks unconditional as a phone moves from join to standby to playback.
  useEffect(() => {
    if (hiddenPause || !online || snapshot?.showStatus !== 'IDLE' || (snapshot?.mapVersion ?? 1) > 1) {
      setShowMarkerFullscreen(false);
    }
  }, [hiddenPause, online, snapshot?.showStatus, snapshot?.mapVersion]);

  // ── JOIN / UNAVAILABLE SCREEN ────────────────────────────────────
  if (phase === 'join' || phase === 'joining') {
    return (
      <div className="min-h-screen flex flex-col justify-between p-5" style={{ background: '#100B11', color: '#FCF6F2' }}>
        <div className="max-w-[440px] w-full mx-auto space-y-6 pt-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span
                className="w-9 h-9 rounded-xl flex items-center justify-center text-white"
                style={{ background: 'linear-gradient(135deg,#FF5A3D,#FF8A3D,#FBBF49)' }}
              >
                <Sparkles className="w-5 h-5" />
              </span>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em]" style={{ color: '#FFB2A3' }}>
                  OptiCrowd · Live
                </p>
                <h1 className="font-display text-[20px] font-bold leading-tight">Join Live Light Show</h1>
              </div>
            </div>
            {onExitToDemo && <button
              type="button"
              onClick={onExitToDemo}
              className="min-h-[40px] px-3.5 rounded-full text-[12px] font-semibold cursor-pointer"
              style={{ background: '#261C29', color: '#FCF6F2' }}
            >
              Event Hub
            </button>}
          </div>

          {/* Account Card (Real Cognito User Account) */}
          <div
            className="rounded-[20px] p-4 space-y-3"
            style={{ background: '#1B131D', border: '1px solid rgba(255,255,255,0.12)' }}
          >
            {userSession ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#3CDCA8' }}>
                      Signed In Account
                    </p>
                    <p className="text-[15px] font-bold truncate">{userSession.displayName}</p>
                    <p className="text-[12px] truncate" style={{ color: '#C8BAC0' }}>{userSession.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => { userCognitoAuth.clearSession(); setUserSession(null); setUserJoinedEvents([]); }}
                    className="px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer shrink-0"
                    style={{ background: '#2A1F2E', color: '#FCF6F2' }}
                  >
                    Sign Out
                  </button>
                </div>
                {userJoinedEvents.length > 0 && (
                  <div className="space-y-1.5 pt-2" style={{ borderTop: '1px solid rgba(255,255,255,0.1)' }}>
                    <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#C8BAC0' }}>
                      Active Events
                    </p>
                    {userJoinedEvents.map((ev) => (
                      <button
                        key={ev.eventId}
                        type="button"
                        onClick={() => { setCodeInput(ev.joinCode); }}
                        className="w-full text-left px-3 py-2 rounded-[12px] flex items-center justify-between cursor-pointer"
                        style={{ background: '#100B11', border: '1px solid rgba(255,255,255,0.14)' }}
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold truncate">{ev.eventName}</p>
                          <p className="text-[11px]" style={{ color: '#A6959C' }}>Code {ev.joinCode} · Slot {ev.slot}</p>
                        </div>
                        <span className="text-[11px] font-bold px-2 py-1 rounded-full" style={{ background: 'rgba(60,220,168,0.16)', color: '#3CDCA8' }}>
                          Use Code
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-bold">OptiCrowd User Account</p>
                    <p className="text-[11px]" style={{ color: '#C8BAC0' }}>
                      Create an account or sign in to save your name and event slot.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setShowAuthCard((s) => !s); setAuthError(null); }}
                    className="px-3.5 py-2 rounded-full text-[12px] font-bold cursor-pointer shrink-0"
                    style={{ background: showAuthCard ? '#2A1F2E' : '#3B82F6', color: '#FFFFFF' }}
                  >
                    {showAuthCard ? 'Hide' : 'Sign In / Up'}
                  </button>
                </div>

                {authError && (
                  <p className="text-[12px] rounded-[10px] p-2.5" style={{ background: 'rgba(255,106,125,0.16)', color: '#FFA6B2' }}>
                    {authError}
                  </p>
                )}
                {authNotice && (
                  <p className="text-[12px] rounded-[10px] p-2.5" style={{ background: 'rgba(60,220,168,0.16)', color: '#3CDCA8' }}>
                    {authNotice}
                  </p>
                )}

                {showAuthCard && (
                  authVerifyEmail ? (
                    <form onSubmit={(e) => void handleUserConfirmCode(e)} className="space-y-2.5">
                      <p className="text-[12px]" style={{ color: '#C8BAC0' }}>
                        Code sent to <strong>{authVerifyEmail}</strong>
                      </p>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        value={authCode}
                        onChange={(e) => setAuthCode(e.target.value)}
                        placeholder="6-digit verification code"
                        className="w-full min-h-[42px] px-3 rounded-[10px] text-[14px] font-mono"
                        style={{ background: '#100B11', border: '1px solid rgba(255,255,255,0.2)', color: '#FCF6F2' }}
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={authBusy}
                          className="flex-1 min-h-[42px] rounded-[10px] text-[13px] font-bold text-white cursor-pointer"
                          style={{ background: 'linear-gradient(135deg,#FF5238,#FF8A3D)' }}
                        >
                          {authBusy ? 'Verifying…' : 'Verify & Sign In'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void userCognitoAuth.resendConfirmationCode(authVerifyEmail).then(() => setAuthNotice('Code resent.')).catch((err) => setAuthError(err instanceof Error ? err.message : 'Resend failed'))}
                          className="px-3 rounded-[10px] text-[12px] font-semibold cursor-pointer"
                          style={{ background: '#261C29', color: '#FCF6F2' }}
                        >
                          Resend
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={(e) => void handleUserAuthSubmit(e)} className="space-y-2.5">
                      <div className="grid grid-cols-3 gap-1 p-1 rounded-[10px]" style={{ background: '#100B11' }}>
                        {(['signin', 'signup', 'forgot'] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => { setAuthTab(t); setAuthError(null); setAuthResetStage('email'); }}
                            className="py-1.5 rounded-[8px] text-[12px] font-semibold cursor-pointer"
                            style={{
                              background: authTab === t ? '#3B82F6' : 'transparent',
                              color: authTab === t ? '#FFFFFF' : '#C8BAC0',
                            }}
                          >
                            {t === 'signin' ? 'Sign In' : t === 'signup' ? 'Create' : 'Reset'}
                          </button>
                        ))}
                      </div>
                      {authTab === 'signup' && (
                        <input
                          type="text"
                          required
                          value={authName}
                          onChange={(e) => setAuthName(e.target.value)}
                          placeholder="Your display name"
                          className="w-full min-h-[42px] px-3 rounded-[10px] text-[13px]"
                          style={{ background: '#100B11', border: '1px solid rgba(255,255,255,0.2)', color: '#FCF6F2' }}
                        />
                      )}
                      <input
                        type="email"
                        required
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="Email address"
                        className="w-full min-h-[42px] px-3 rounded-[10px] text-[13px]"
                        style={{ background: '#100B11', border: '1px solid rgba(255,255,255,0.2)', color: '#FCF6F2' }}
                      />
                      {authTab === 'forgot' && authResetStage === 'code' && (
                        <input
                          type="text"
                          required
                          value={authCode}
                          onChange={(e) => setAuthCode(e.target.value)}
                          placeholder="Email reset code"
                          className="w-full min-h-[42px] px-3 rounded-[10px] text-[13px] font-mono"
                          style={{ background: '#100B11', border: '1px solid rgba(255,255,255,0.2)', color: '#FCF6F2' }}
                        />
                      )}
                      {(authTab !== 'forgot' || authResetStage === 'code') && (
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={authPassword}
                          onChange={(e) => setAuthPassword(e.target.value)}
                          placeholder={authTab === 'signin' ? 'Password' : '8+ chars (A-Z, a-z, 0-9, symbol)'}
                          className="w-full min-h-[42px] px-3 rounded-[10px] text-[13px]"
                          style={{ background: '#100B11', border: '1px solid rgba(255,255,255,0.2)', color: '#FCF6F2' }}
                        />
                      )}
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="w-full min-h-[42px] rounded-[10px] text-[13px] font-bold text-white cursor-pointer"
                        style={{ background: 'linear-gradient(135deg,#FF5238,#FF8A3D)' }}
                      >
                        {authBusy
                          ? 'Please wait…'
                          : authTab === 'signin'
                            ? 'Sign In'
                            : authTab === 'signup'
                              ? 'Create Account'
                              : authResetStage === 'email'
                                ? 'Send Reset Code'
                                : 'Save New Password'}
                      </button>
                    </form>
                  )
                )}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => void handleJoin(e, false)}
            className="rounded-[24px] p-5 space-y-4"
            style={{ background: '#1B131D', border: '1px solid rgba(255,255,255,0.12)' }}
          >
            {onExitToDemo && <div className="space-y-1.5">
              <label htmlFor="live-api-url" className="text-[12px] font-bold uppercase tracking-wider" style={{ color: '#C8BAC0' }}>
                Live Server URL
              </label>
              <input
                id="live-api-url"
                type="url"
                value={apiBase}
                onChange={(e) => { setApiBase(e.target.value); setErrorMsg(null); }}
                placeholder="http://127.0.0.1:8787"
                className="w-full min-h-[48px] px-3.5 rounded-[12px] text-[14px]"
                style={{ background: '#100B11', border: '1px solid rgba(255,255,255,0.2)', color: '#FCF6F2' }}
              />
            </div>}

            <div className="space-y-1.5">
              <label htmlFor="live-event-code" className="text-[12px] font-bold uppercase tracking-wider" style={{ color: '#C8BAC0' }}>
                Event Code or QR Link
              </label>
              <input
                id="live-event-code"
                type="text"
                value={codeInput}
                onChange={(e) => { setCodeInput(e.target.value); setErrorMsg(null); }}
                placeholder="2027"
                className="w-full min-h-[52px] px-4 rounded-[12px] text-[18px] font-mono font-bold uppercase tracking-widest"
                style={{ background: '#100B11', border: '1px solid rgba(255,255,255,0.2)', color: '#FCF6F2' }}
              />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-[12px] p-3 flex items-start gap-2.5 text-[13px]"
                style={{ background: 'rgba(255,106,125,0.16)', color: '#FFA6B2', border: '1px solid rgba(255,106,125,0.3)' }}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={phase === 'joining'}
              className="w-full min-h-[52px] rounded-[14px] text-[15px] font-bold text-white cursor-pointer disabled:opacity-60"
              style={{ background: 'linear-gradient(135deg,#FF5238,#FF8A3D,#FBBF49)' }}
            >
              {phase === 'joining' ? 'Connecting & syncing clock…' : 'Join Live Event'}
            </button>
          </form>

          <p className="text-[12px] text-center leading-relaxed" style={{ color: '#A6959C' }}>
            Live mode never falls back to sample data. No GPS, camera, or hardware IDs required for the 4-slot show.
          </p>
        </div>
      </div>
    );
  }

  // ── EXITED SCREEN (Host updates cannot undo local Exit) ────────────
  if (phase === 'exited') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center gap-4" style={{ background: NEUTRAL_HEX, color: '#FCF6F2' }}>
        <h2 className="font-display text-[24px] font-bold">You exited the live show</h2>
        <p className="text-[14px] max-w-[300px]" style={{ color: 'rgba(252,246,242,0.78)' }}>
          Your slot was released. The organiser cannot turn your screen back on unless you explicitly rejoin.
        </p>
        <div className="flex flex-col gap-2.5 w-full max-w-[280px] pt-2">
          <button
            type="button"
            onClick={() => void handleJoin(undefined, true)}
            className="w-full min-h-[48px] rounded-[14px] font-bold text-[#100B11] bg-white cursor-pointer"
          >
            Join Again
          </button>
          {onExitToDemo && <button
            type="button"
            onClick={onExitToDemo}
            className="w-full min-h-[44px] rounded-[14px] text-[13px] font-semibold cursor-pointer"
            style={{ background: 'rgba(255,255,255,0.12)', color: '#FFFFFF' }}
          >
            Open Demo App
          </button>}
        </div>
      </div>
    );
  }

  // ── FULLSCREEN GENUINE DICT_4X4_50 MARKER (pure B&W, white quiet zone, zero inversion) ──
  if (showMarkerFullscreen && !showLiveColor && session?.markerId !== null && session?.markerId !== undefined) {
    const grid = getAruco4x4Grid(session.markerId);
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col items-center justify-between p-5"
        style={{ background: '#FFFFFF', color: '#000000' }}
      >
        <div className="w-full flex items-center justify-between">
          <span className="text-[13px] font-bold">
            Marker #{session.markerId} · {session.eventName} · {session.slot}
          </span>
          <button
            type="button"
            onClick={() => setShowMarkerFullscreen(false)}
            className="min-h-[44px] px-4 rounded-full text-[13px] font-bold cursor-pointer"
            style={{ background: '#000000', color: '#FFFFFF' }}
          >
            Done
          </button>
        </div>

        <svg
          viewBox="0 0 8 8"
          shapeRendering="crispEdges"
          role="img"
          aria-label={`Official OpenCV DICT_4X4_50 marker ID ${session.markerId}`}
          style={{ width: 'min(82vw, 72vh, 480px)', height: 'min(82vw, 72vh, 480px)' }}
        >
          <rect x="0" y="0" width="8" height="8" fill="#FFFFFF" />
          <rect x="1" y="1" width="6" height="6" fill="#000000" />
          {grid.map((row, r) =>
            row.map((bit, c) =>
              bit === 0 ? (
                <rect key={`${r}-${c}`} x={c + 2} y={r + 2} width="1" height="1" fill="#FFFFFF" />
              ) : null,
            ),
          )}
        </svg>

        <p className="text-[13px] font-semibold text-center" style={{ color: '#222222' }}>
          Hold screen steady facing the OptiCrowd Scanner camera · Brightness max recommended
        </p>
      </div>
    );
  }

  // ── ACTIVE / WAITING / STANDBY FULLSCREEN DISPLAY ──────────────────
  const bg = showLiveColor && activeFrame ? activeFrame.hex : NEUTRAL_HEX;
  const statusLabel = (() => {
    if (!online) return 'Offline · Standby';
    if (hiddenPause) return 'Paused · Resync required';
    if (pollStale || pollError) return 'Reconnecting…';
    if (!clockSync?.valid) return 'Clock sync needed';
    if (snapshot?.showStatus === 'STOPPED') return 'Stopped';
    if (snapshot?.showStatus === 'COMPLETED') return 'Show complete';
    if (snapshot?.showStatus === 'EXPIRED') return 'Lease expired · Standby';
    if (countdownSec !== null) return `Starting in ${countdownSec}s`;
    if (showLiveColor) return `Synced · ${session?.slot ?? ''}`;
    if (snapshot?.showStatus === 'PREPARED') return `Ready · ${session?.slot ?? ''}`;
    return `Waiting · ${session?.slot ?? ''}`;
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between p-5 select-none transition-colors duration-150"
      style={{
        background: bg,
        color: '#FFFFFF',
        paddingTop: 'max(16px, env(safe-area-inset-top))',
        paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
      }}
      role="region"
      aria-label="Live synchronized light show display"
    >
      {/* Minimal Top Bar — Always-Visible Exit */}
      <div className="flex items-center justify-between gap-2">
        <span
          className="px-3 py-1.5 rounded-full text-[12px] font-bold flex items-center gap-1.5"
          style={{ background: 'rgba(9,19,43,0.72)', backdropFilter: 'blur(8px)' }}
        >
          <span
            className="w-2 h-2 rounded-full"
            style={{
              background: showLiveColor
                ? '#3CDCA8'
                : !online || pollStale || hiddenPause
                  ? '#FF6A7D'
                  : '#FBBF49',
            }}
          />
          {statusLabel}
        </span>

        <button
          type="button"
          onClick={() => void handleExitShow()}
          className="min-h-[44px] px-4 rounded-full text-[13px] font-bold flex items-center gap-1.5 cursor-pointer"
          style={{
            background: 'rgba(16,11,17,0.82)',
            border: '1px solid rgba(255,255,255,0.28)',
            color: '#FFFFFF',
          }}
        >
          <X className="w-4 h-4" />
          Exit Show
        </button>
      </div>

      {/* Center Status (Hidden while pure live light is playing) */}
      {!showLiveColor && (
        <div
          className="mx-auto max-w-[340px] w-full rounded-[22px] p-5 text-center space-y-2.5"
          style={{ background: 'rgba(16,29,61,0.9)', border: '1px solid rgba(255,255,255,0.16)' }}
        >
          {(!online || pollError || pollStale) && <WifiOff className="w-7 h-7 mx-auto text-[#FF6A7D]" />}
          <p className="text-[11px] font-bold uppercase tracking-[0.14em]" style={{ color: '#FBBF49' }}>
            {session?.eventName} · Slot {session?.slot}
          </p>
          <h2 className="font-display text-[22px] font-bold">
            {hiddenPause
              ? 'Display paused'
              : !online
                ? 'Connection lost'
                : countdownSec !== null
                  ? `Starting in ${countdownSec}s`
                  : snapshot?.showStatus === 'STOPPED'
                    ? 'Show stopped'
                    : snapshot?.showStatus === 'COMPLETED'
                      ? 'Thank you — show ended'
                      : snapshot?.showStatus === 'EXPIRED'
                        ? 'Waiting for organiser'
                        : 'Ready for cue'}
          </h2>
          <p className="text-[13px]" style={{ color: 'rgba(255,255,255,0.78)' }}>
            {hiddenPause
              ? 'Tap below to resync your clock and snapshot before resuming.'
              : pollError
                ? pollError
                : `Assigned to ${session?.label} (${session?.slot}). Keep this screen open.`}
          </p>

          {(hiddenPause || !clockSync?.valid) && online && (
            <button
              type="button"
              onClick={() => void handleResumeAfterBackground()}
              className="w-full min-h-[48px] mt-1 rounded-[12px] bg-white text-[#121C32] font-bold text-[14px] flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Resync &amp; Resume
            </button>
          )}
          {!hiddenPause && online && (
            <div
              className="rounded-[14px] p-3 text-left space-y-2.5 mt-2"
              style={{ background: 'rgba(9,19,43,0.72)', border: '1px solid rgba(255,255,255,0.12)' }}
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-2 font-semibold text-white">
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/80 shrink-0"
                    style={{ background: standbyPreviewHex }}
                  />
                  Pos ({effectiveU.toFixed(2)}, {effectiveV.toFixed(2)})
                </span>
                <span className="font-mono text-[10px]" style={{ color: '#FBBF49' }}>
                  {trackingModeLabel}
                  {stepCount > 0 ? ` · ${stepCount} stp` : ''}
                </span>
              </div>

              {sensorPermissionNeeded && (
                <button
                  type="button"
                  onClick={() => {
                    void requestMotionSensorsPermission().then((res) => {
                      if (res === 'granted') {
                        setSensorPermissionNeeded(false);
                        setTrackingEnabled(true);
                      }
                    });
                  }}
                  className="w-full min-h-[38px] rounded-[10px] text-[12px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{ background: '#FBBF49', color: '#100B11' }}
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Enable Motion &amp; Compass Tracking
                </button>
              )}

              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Move Left"
                    onClick={() => nudgeByDelta(-0.1, 0)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/10 text-white cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move Up"
                    onClick={() => nudgeByDelta(0, -0.1)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/10 text-white cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move Down"
                    onClick={() => nudgeByDelta(0, 0.1)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/10 text-white cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move Right"
                    onClick={() => nudgeByDelta(0.1, 0)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/10 text-white cursor-pointer"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={recenterPosition}
                  className="h-8 px-2.5 rounded-lg text-[11px] font-semibold bg-white/10 text-white flex items-center gap-1 cursor-pointer"
                >
                  <LocateFixed className="w-3 h-3" />
                  Center
                </button>
              </div>
            </div>
          )}

          {!hiddenPause && online && session?.markerId !== null && session?.markerId !== undefined && (
            <button
              type="button"
              onClick={() => setShowMarkerFullscreen(true)}
              className="w-full min-h-[48px] mt-1 rounded-[12px] bg-white text-[#121C32] font-bold text-[14px] cursor-pointer"
            >
              Show Marker #{session.markerId} for Scanner
            </button>
          )}
        </div>
      )}

      {/* Subtle Bottom Collapsible Details (NO ads, NO fake Signal buttons in live mode) */}
      <div className="flex flex-col items-center gap-2">
        {detailsOpen && (
          <div
            className="w-full max-w-[360px] rounded-[18px] p-3.5 space-y-2.5 text-[12px]"
            style={{ background: 'rgba(16,11,17,0.85)', border: '1px solid rgba(255,255,255,0.18)' }}
          >
            <div className="flex justify-between">
              <span style={{ color: '#C8BAC0' }}>Event</span>
              <span className="font-semibold">{session?.joinCode} · Slot {session?.slot}</span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: '#C8BAC0' }}>Clock sync</span>
              <span className="font-mono">
                {clockSync?.valid ? `±${Math.round(clockSync.uncertaintyMs)} ms` : 'Unsynced'}
              </span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: '#C8BAC0' }}>Show / Epoch</span>
              <span className="font-mono">v{snapshot?.showVersion ?? 0} / e{snapshot?.authorityEpoch ?? 0}</span>
            </div>
            <div className="flex justify-between items-center">
              <span style={{ color: '#C8BAC0' }}>Position ({trackingModeLabel})</span>
              <span className="font-mono flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/70 inline-block"
                  style={{ background: activeFrame?.hex ?? standbyPreviewHex }}
                />
                ({effectiveU.toFixed(2)}, {effectiveV.toFixed(2)})
              </span>
            </div>
            <div className="flex items-center justify-between gap-1.5 pt-0.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Move Left"
                  onClick={() => nudgeByDelta(-0.1, 0)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/10 text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Move Up"
                  onClick={() => nudgeByDelta(0, -0.1)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/10 text-white cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Move Down"
                  onClick={() => nudgeByDelta(0, 0.1)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/10 text-white cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Move Right"
                  onClick={() => nudgeByDelta(0.1, 0)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/10 text-white cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={recenterPosition}
                className="h-8 px-2.5 rounded-lg text-[11px] font-semibold bg-white/10 text-white flex items-center gap-1 cursor-pointer"
              >
                <LocateFixed className="w-3 h-3" />
                Center
              </button>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLowPower((v) => !v)}
                className="flex-1 min-h-[40px] rounded-[10px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                style={{ background: lowPower ? '#FBBF49' : 'rgba(255,255,255,0.14)', color: lowPower ? '#100B11' : '#FFFFFF' }}
              >
                <BatteryCharging className="w-3.5 h-3.5" />
                {lowPower ? 'Static ON' : 'Low-Power'}
              </button>
              <button
                type="button"
                onClick={() => setReducedMotion((v) => !v)}
                className="flex-1 min-h-[40px] rounded-[10px] font-semibold cursor-pointer"
                style={{ background: reducedMotion ? '#FF6B52' : 'rgba(255,255,255,0.14)', color: '#FFFFFF' }}
              >
                {reducedMotion ? 'Calm ON' : 'Calm Mode'}
              </button>
              <button
                type="button"
                onClick={() => void handleExitShow()}
                aria-label="Leave show"
                className="min-h-[40px] px-3 rounded-[10px] font-semibold flex items-center justify-center cursor-pointer"
                style={{ background: 'rgba(255,106,125,0.22)', color: '#FFA6B2' }}
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setDetailsOpen((v) => !v)}
          className="min-h-[36px] px-3.5 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          style={{ background: 'rgba(16,11,17,0.58)', color: 'rgba(255,255,255,0.82)' }}
        >
          {detailsOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          {detailsOpen ? 'Hide info' : `${session?.slot ?? ''} · Info`}
        </button>
      </div>
    </div>
  );
};
