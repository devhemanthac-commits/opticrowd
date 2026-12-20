// Authenticated Scanner HTTP client targeting sync-server/ or deployed AWS HTTP API.
// Zero raw video frames, photos, or permanent AWS keys ever leave the browser.

import type { CameraObservationBatch, CameraObservationResult } from '../../../Core/src/contracts/types.ts';

export interface ActiveMarkerEntry {
  readonly eventId: string;
  readonly zoneId: string;
  readonly registrationEpoch: number;
  readonly markerId: number | null;
  readonly participantId: string;
  readonly slot: 'TL' | 'TR' | 'BL' | 'BR';
  readonly connected: boolean;
  readonly approvedPos: { readonly u: number; readonly v: number } | null;
}

export interface DraftMapParticipant {
  readonly participantId: string;
  readonly markerId: number | null;
  readonly u: number;
  readonly v: number;
  readonly suggestedSlot?: 'TL' | 'TR' | 'BL' | 'BR' | null;
  readonly uncertainty: number;
  readonly mappingSource: string;
}

export interface DraftMapState {
  readonly draftVersion: number;
  readonly zoneId: string;
  readonly cameraSessionId: string;
  readonly frame: 'view-normalized';
  readonly capturedAtMs: number;
  readonly expectedCount: number;
  readonly acceptedCount: number;
  readonly rejectedCount: number;
  readonly missingParticipantIds: readonly string[];
  readonly duplicateMarkerIds: readonly number[];
  readonly unmatchedMarkerIds: readonly number[];
  readonly cameraShiftedWarning: boolean;
  readonly mirrorWarning: boolean;
  readonly slotMatchAmbiguous: boolean;
  readonly warnings: readonly string[];
  readonly participants: Readonly<Record<string, DraftMapParticipant>>;
}

export interface ScannerSessionState {
  readonly apiBase: string;
  readonly eventId: string;
  readonly eventName: string;
  readonly joinCode: string;
  readonly zoneId: string;
  readonly sessionId: string;
  readonly registrationEpoch: number;
  readonly token: string;
  readonly role: 'organizer' | 'camera-session';
  readonly expiresAtMs: number;
}

function cleanBase(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

async function reqJson<T>(url: string, init: RequestInit = {}, token?: string): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      accept: 'application/json',
      'cache-control': 'no-store',
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    throw new Error(String(data['message'] || data['error'] || `HTTP ${res.status}`));
  }
  return data as T;
}

export async function checkBackendHealth(apiBase: string): Promise<{ ok: boolean; latencyMs: number }> {
  const t0 = performance.now();
  try {
    const res = await reqJson<{ status?: string }>(`${cleanBase(apiBase)}/health`);
    return { ok: res.status === 'healthy', latencyMs: Math.round(performance.now() - t0) };
  } catch {
    return { ok: false, latencyMs: Math.round(performance.now() - t0) };
  }
}

export async function pairWithCode(
  apiBase: string,
  eventId: string,
  sessionId: string,
  pairingCode: string,
): Promise<ScannerSessionState> {
  const base = cleanBase(apiBase);
  const res = await reqJson<{
    eventId: string;
    sessionId: string;
    zoneId: string;
    registrationEpoch: number;
    cameraToken: string;
    expiresAtMs: number;
    eventName: string;
    joinCode: string;
  }>(`${base}/events/${encodeURIComponent(eventId)}/camera-sessions/${encodeURIComponent(sessionId)}/pair`, {
    method: 'POST',
    body: JSON.stringify({ pairingCode }),
  });
  return {
    apiBase: base,
    eventId: res.eventId,
    eventName: res.eventName,
    joinCode: res.joinCode,
    zoneId: res.zoneId,
    sessionId: res.sessionId,
    registrationEpoch: res.registrationEpoch,
    token: res.cameraToken,
    role: 'camera-session',
    expiresAtMs: res.expiresAtMs,
  };
}

export async function openOrganizerCameraSession(
  apiBase: string,
  eventId: string,
  zoneId: string,
  organizerToken: string,
): Promise<ScannerSessionState> {
  const base = cleanBase(apiBase);
  const snap = await reqJson<{ name: string; joinCode: string; registrationEpoch: number }>(
    `${base}/events/${encodeURIComponent(eventId)}/snapshot`,
    { method: 'GET' },
    organizerToken,
  );
  const opened = await reqJson<{
    sessionId: string;
    zoneId: string;
    registrationEpoch: number;
    expiresAtMs: number;
  }>(`${base}/events/${encodeURIComponent(eventId)}/camera-sessions`, {
    method: 'POST',
    body: JSON.stringify({ zoneId }),
  }, organizerToken);
  return {
    apiBase: base,
    eventId,
    eventName: snap.name,
    joinCode: snap.joinCode,
    zoneId: opened.zoneId,
    sessionId: opened.sessionId,
    registrationEpoch: opened.registrationEpoch,
    token: organizerToken,
    role: 'organizer',
    expiresAtMs: opened.expiresAtMs,
  };
}

export async function fetchActiveMarkers(session: ScannerSessionState): Promise<readonly ActiveMarkerEntry[]> {
  const res = await reqJson<{ markers: ActiveMarkerEntry[] }>(
    `${session.apiBase}/events/${encodeURIComponent(session.eventId)}/markers`,
    { method: 'GET' },
    session.token,
  );
  return res.markers;
}

export async function submitObservationBatch(
  session: ScannerSessionState,
  batch: CameraObservationBatch,
): Promise<{ ok: boolean; validation: CameraObservationResult; draftMap: DraftMapState | null }> {
  return reqJson(
    `${session.apiBase}/events/${encodeURIComponent(session.eventId)}/maps/observations`,
    { method: 'POST', body: JSON.stringify(batch) },
    session.token,
  );
}

export async function fetchDraftAndActiveMap(session: ScannerSessionState): Promise<{
  activeMapVersion: number;
  activeMap: { mapVersion: number; participants: Record<string, DraftMapParticipant> } | null;
  draftMap: DraftMapState | null;
}> {
  return reqJson(
    `${session.apiBase}/events/${encodeURIComponent(session.eventId)}/maps/draft`,
    { method: 'GET' },
    session.token,
  );
}

export async function approveMap(
  session: ScannerSessionState,
  participants: Record<string, DraftMapParticipant>,
): Promise<{ ok: boolean; mapVersion: number }> {
  return reqJson(
    `${session.apiBase}/events/${encodeURIComponent(session.eventId)}/maps/approve`,
    { method: 'POST', body: JSON.stringify({ participants }) },
    session.token,
  );
}

export async function closeCameraSession(session: ScannerSessionState): Promise<void> {
  try {
    await reqJson(
      `${session.apiBase}/events/${encodeURIComponent(session.eventId)}/camera-sessions/${encodeURIComponent(session.sessionId)}/close`,
      { method: 'POST' },
      session.token,
    );
  } catch {
    // Best-effort cleanup
  }
}
