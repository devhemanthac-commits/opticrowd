// Strict Live Mode HTTP client for OptiCrowd Attendee Browser (Android & iPhone).
// Reuses Core's NTP clock sync and strict state machine types.
// Zero fixture fallbacks — failed live requests always surface an explicit error.

import {
  buildNtpSample,
  computeClockSyncEstimate,
  type ClockSyncEstimate,
  type ShowManifest,
} from '../../../Core/src/index.ts';

export type SlotId = 'TL' | 'TR' | 'BL' | 'BR';

export interface LiveSession {
  readonly apiBase: string;
  readonly eventId: string;
  readonly joinCode: string;
  readonly eventName: string;
  readonly venue: string;
  readonly participantId: string;
  readonly guestToken: string;
  readonly markerId: number | null;
  readonly registrationEpoch: number;
  readonly slot: SlotId;
  readonly label: string;
  readonly u: number;
  readonly v: number;
  readonly zoneId: string;
}

export interface LiveSlotSnapshot {
  readonly slot: SlotId;
  readonly label: string;
  readonly u: number;
  readonly v: number;
  readonly mappingSource?: string;
  readonly positionUpdatedAtMs?: number | null;
  readonly positionStale?: boolean;
  readonly motionState?: string;
  readonly occupied: boolean;
  readonly connected: boolean;
  readonly ready: boolean;
}

export interface LiveEventSnapshot {
  readonly mode: string;
  readonly serverNowMs: number;
  readonly eventId: string;
  readonly joinCode: string;
  readonly name: string;
  readonly venue: string;
  readonly eventStatus: 'DRAFT' | 'OPEN' | 'CLOSED';
  readonly zoneId: string;
  readonly mapVersion: number;
  readonly authorityEpoch: number;
  readonly showVersion: number;
  readonly showStatus: 'IDLE' | 'PREPARED' | 'COMMITTED' | 'PLAYING' | 'STOPPED' | 'EXPIRED' | 'COMPLETED';
  readonly preparedExpiresAtMs: number | null;
  readonly manifest: ShowManifest | null;
  readonly startAtMs: number | null;
  readonly durationMs: number;
  readonly leaseUntilMs: number | null;
  readonly slots: readonly LiveSlotSnapshot[];
  readonly occupiedCount: number;
  readonly connectedCount: number;
  readonly readyCount: number;
}

export class LiveApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'LiveApiError';
    this.status = status;
    this.code = code;
  }
}

export function normalizeApiBase(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

/**
 * Strictly parses a manual code, canonical join URL (?mode=live&code=2027),
 * or the legacy JSON QR payload {"app":"opticrowd","eventId":"...","code":"2027"}.
 * Never matches arbitrary substrings inside unrelated text.
 */
export function parseJoinInput(raw: string): { code: string; eventId?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^[A-Za-z0-9_-]{3,24}$/.test(trimmed)) {
    return { code: trimmed.toUpperCase() };
  }

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      if (obj['app'] !== 'opticrowd' || typeof obj['code'] !== 'string') return null;
      const code = obj['code'].trim().toUpperCase();
      if (!/^[A-Z0-9_-]{3,24}$/.test(code)) return null;
      const eventId = typeof obj['eventId'] === 'string' && /^[A-Za-z0-9_-]{2,64}$/.test(obj['eventId'])
        ? obj['eventId']
        : undefined;
      return eventId ? { code, eventId } : { code };
    } catch {
      return null;
    }
  }

  try {
    const parsed = new URL(trimmed);
    const codeParam = parsed.searchParams.get('code')?.trim().toUpperCase() ?? '';
    if (/^[A-Z0-9_-]{3,24}$/.test(codeParam)) {
      const eventId = parsed.searchParams.get('eventId')?.trim();
      return eventId && /^[A-Za-z0-9_-]{2,64}$/.test(eventId)
        ? { code: codeParam, eventId }
        : { code: codeParam };
    }
  } catch {
    return null;
  }

  return null;
}

const SESSION_KEY_PREFIX = 'opticrowd.live.session.';

export function saveLiveSession(session: LiveSession): void {
  try {
    sessionStorage.setItem(SESSION_KEY_PREFIX + session.joinCode.toUpperCase(), JSON.stringify(session));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function loadLiveSession(joinCode: string): LiveSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY_PREFIX + joinCode.trim().toUpperCase());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LiveSession>;
    if (
      typeof parsed.apiBase === 'string' &&
      typeof parsed.eventId === 'string' &&
      typeof parsed.participantId === 'string' &&
      typeof parsed.guestToken === 'string' &&
      (parsed.slot === 'TL' || parsed.slot === 'TR' || parsed.slot === 'BL' || parsed.slot === 'BR')
    ) {
      return parsed as LiveSession;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearLiveSession(joinCode: string): void {
  try {
    sessionStorage.removeItem(SESSION_KEY_PREFIX + joinCode.trim().toUpperCase());
  } catch {
    // Ignore
  }
}

async function requestJson<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 5_000,
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        'cache-control': 'no-store',
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      throw new LiveApiError(res.status, 'INVALID_RESPONSE', 'Server returned non-JSON response.');
    }
    if (!res.ok) {
      throw new LiveApiError(
        res.status,
        typeof json['error'] === 'string' ? json['error'] : `HTTP_${res.status}`,
        typeof json['message'] === 'string' ? json['message'] : `Request failed (HTTP ${res.status}).`,
      );
    }
    return json as T;
  } catch (err) {
    if (err instanceof LiveApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new LiveApiError(0, 'TIMEOUT', 'Live server timed out.');
    }
    throw new LiveApiError(0, 'NETWORK_ERROR', 'Live server is unreachable.');
  } finally {
    window.clearTimeout(timer);
  }
}

export async function resolveAndJoinEvent(
  rawApiBase: string,
  rawCodeInput: string,
  reuseExistingSession = true,
  options?: { readonly authIdToken?: string | null; readonly displayName?: string | null },
): Promise<{ session: LiveSession; snapshot: LiveEventSnapshot }> {
  const apiBase = normalizeApiBase(rawApiBase);
  if (!apiBase) {
    throw new LiveApiError(0, 'NOT_CONFIGURED', 'No live server URL is configured.');
  }
  const parsed = parseJoinInput(rawCodeInput);
  if (!parsed) {
    throw new LiveApiError(400, 'INVALID_CODE', 'Enter a valid event code (3-24 letters/numbers) or join QR link.');
  }

  const resolved = await requestJson<{
    eventId: string;
    joinCode: string;
    name: string;
    venue: string;
    status: string;
  }>(`${apiBase}/events/resolve`, {
    method: 'POST',
    body: JSON.stringify({ code: parsed.code }),
  });

  if (resolved.status !== 'OPEN') {
    throw new LiveApiError(403, 'EVENT_CLOSED', `Event "${resolved.name}" is ${resolved.status}.`);
  }

  const saved = reuseExistingSession ? loadLiveSession(resolved.joinCode) : null;
  const body: Record<string, string> = { code: resolved.joinCode };
  if (saved && saved.eventId === resolved.eventId && saved.apiBase === apiBase) {
    body['participantId'] = saved.participantId;
    body['guestToken'] = saved.guestToken;
  }
  const trimmedName = options?.displayName?.trim();
  if (trimmedName) {
    body['displayName'] = trimmedName.slice(0, 32);
  }

  const useMemberRoute = Boolean(options?.authIdToken) && !apiBase.startsWith('/api');
  const joinPath = useMemberRoute
    ? `${apiBase}/me/events/${encodeURIComponent(resolved.eventId)}/join`
    : `${apiBase}/events/${encodeURIComponent(resolved.eventId)}/join`;

  const joined = await requestJson<{
    eventId: string;
    joinCode: string;
    eventName: string;
    venue: string;
    participantId: string;
    guestToken: string;
    markerId?: number | null;
    registrationEpoch?: number;
    slot: SlotId;
    label: string;
    u: number;
    v: number;
    zoneId: string;
    snapshot: LiveEventSnapshot;
  }>(joinPath, {
    method: 'POST',
    headers: useMemberRoute && options?.authIdToken ? { authorization: `Bearer ${options.authIdToken}` } : undefined,
    body: JSON.stringify(body),
  });

  const session: LiveSession = {
    apiBase,
    eventId: joined.eventId,
    joinCode: joined.joinCode,
    eventName: joined.eventName,
    venue: joined.venue,
    participantId: joined.participantId,
    guestToken: joined.guestToken,
    markerId: typeof joined.markerId === 'number' ? joined.markerId : null,
    registrationEpoch: typeof joined.registrationEpoch === 'number' ? joined.registrationEpoch : 1,
    slot: joined.slot,
    label: joined.label,
    u: joined.u,
    v: joined.v,
    zoneId: joined.zoneId,
  };
  saveLiveSession(session);
  return { session, snapshot: joined.snapshot };
}

export async function syncServerClock(apiBase: string, rounds = 5): Promise<ClockSyncEstimate> {
  const base = normalizeApiBase(apiBase);
  const samples = [];
  for (let i = 0; i < rounds; i++) {
    const t1 = performance.now();
    try {
      const res = await requestJson<{ serverRecvMs: number; serverSendMs: number }>(
        `${base}/time`,
        { method: 'GET' },
        3_000,
      );
      const t4 = performance.now();
      samples.push(buildNtpSample(t1, res.serverRecvMs, res.serverSendMs, t4));
    } catch {
      // Skip failed round; computeClockSyncEstimate enforces minimum valid samples
    }
  }
  return computeClockSyncEstimate(samples, 400, 3);
}

export async function fetchLiveSnapshot(
  session: LiveSession,
): Promise<LiveEventSnapshot> {
  return requestJson<LiveEventSnapshot>(
    `${session.apiBase}/events/${encodeURIComponent(session.eventId)}/snapshot`,
    {
      method: 'GET',
      headers: { authorization: `Bearer ${session.guestToken}` },
    },
    4_000,
  );
}

export async function sendLiveReadyAck(
  session: LiveSession,
  epoch: number,
  showVersion: number,
  mapVersion: number,
  uncertaintyMs: number,
): Promise<void> {
  await requestJson(
    `${session.apiBase}/events/${encodeURIComponent(session.eventId)}/ready`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${session.guestToken}` },
      body: JSON.stringify({
        participantId: session.participantId,
        epoch,
        showVersion,
        mapVersion,
        uncertaintyMs: Number.isFinite(uncertaintyMs) ? Math.round(uncertaintyMs * 10) / 10 : 0,
      }),
    },
    4_000,
  );
}

export interface PoseUpdatePayload {
  readonly seq: number;
  readonly motionState: 'STATIONARY' | 'ROTATING' | 'TRANSLATING' | 'SHAKE';
  readonly trackingState?: 'normal' | 'limited' | 'lost';
  readonly positionStale?: boolean;
  readonly u?: number;
  readonly v?: number;
  readonly deltaU?: number;
  readonly deltaV?: number;
  readonly mappingSource?: string;
  readonly arCapability?: string;
  readonly uncertainty?: number;
}

export interface PoseUpdateResponse {
  readonly ok: boolean;
  readonly slot: SlotId;
  readonly u: number;
  readonly v: number;
  readonly mappingSource?: string;
  readonly positionStale: boolean;
  readonly snapshot: LiveEventSnapshot;
}

export async function sendLivePoseUpdate(
  session: LiveSession,
  payload: PoseUpdatePayload,
): Promise<PoseUpdateResponse> {
  return requestJson<PoseUpdateResponse>(
    `${session.apiBase}/events/${encodeURIComponent(session.eventId)}/pose`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${session.guestToken}` },
      body: JSON.stringify(payload),
    },
    4_000,
  );
}

export async function leaveLiveEvent(session: LiveSession): Promise<void> {
  try {
    await requestJson(
      `${session.apiBase}/events/${encodeURIComponent(session.eventId)}/leave`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${session.guestToken}` },
        body: JSON.stringify({ participantId: session.participantId }),
      },
      3_000,
    );
  } catch {
    // Best-effort server release; local Exit ALWAYS succeeds immediately
  } finally {
    clearLiveSession(session.joinCode);
  }
}
