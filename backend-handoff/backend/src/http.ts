import crypto from 'node:crypto';
import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyHandlerV2,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';
import {
  constantTimeEqualHex,
  extractBearerToken,
  getAuthenticatedUser,
  getOrganizerIdentity,
  hashOpaqueToken,
  isEventOwner,
} from './auth.ts';
import {
  ConditionalCheckFailedError,
  createDynamoSyncStore,
  type SyncStore,
} from './store.ts';
import {
  buildValidatedManifest,
  CAMERA_SESSION_TTL_MS,
  DEFAULT_PREPARE_WINDOW_MS,
  isValidEventId,
  isValidJoinCode,
  Keys,
  MAX_ATTENDEE_MARKER_ID,
  MAX_LEASE_MS,
  MIN_ATTENDEE_MARKER_ID,
  normalizeCode,
  PARTICIPANT_STALE_MS,
  RESERVED_ANCHOR_IDS,
  SLOT_DEFS,
  type ApprovedParticipantPosition,
  type CameraSessionItem,
  type EventMetaItem,
  type MapDraftItem,
  type MapVersionItem,
  type OrgEventSummaryItem,
  type ShowStatus,
  type SlotClaimItem,
  type UserJoinedEventItem,
  type UserProfileItem,
} from './types.ts';

export interface HandlerDeps {
  readonly store: SyncStore;
  readonly nowFn: () => number;
  readonly allowedOrigins: readonly string[];
}

function getCorsHeaders(event: APIGatewayProxyEventV2, allowedOrigins: readonly string[]): Record<string, string> {
  const origin = event.headers?.['origin'] ?? event.headers?.['Origin'] ?? '';
  const allowOrigin =
    allowedOrigins.includes('*')
      ? '*'
      : origin && allowedOrigins.includes(origin)
        ? origin
        : '';

  const headers: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
    'access-control-allow-headers': 'Authorization, Content-Type, Cache-Control',
    'vary': 'Origin',
  };
  if (allowOrigin) headers['access-control-allow-origin'] = allowOrigin;
  return headers;
}

function jsonResponse(
  event: APIGatewayProxyEventV2,
  deps: HandlerDeps,
  statusCode: number,
  body: unknown,
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: getCorsHeaders(event, deps.allowedOrigins),
    body: JSON.stringify(body),
  };
}

function parseBody(event: APIGatewayProxyEventV2): Record<string, unknown> {
  if (!event.body) return {};
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;
  if (raw.length > 64 * 1024) throw new Error('PAYLOAD_TOO_LARGE');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('INVALID_JSON');
  }
  return parsed as Record<string, unknown>;
}

/**
 * Pure lifecycle reconciliation — enforces expiry & completion immediately in
 * application logic rather than relying on asynchronous DynamoDB TTL deletion.
 */
export function computeEffectiveShowState(meta: EventMetaItem, now: number): {
  showStatus: ShowStatus;
  leaseUntilMs: number | null;
} {
  if (
    meta.showStatus === 'PREPARED' &&
    meta.preparedExpiresAtMs !== null &&
    now > meta.preparedExpiresAtMs
  ) {
    return { showStatus: 'EXPIRED', leaseUntilMs: null };
  }
  if (meta.showStatus === 'COMMITTED' || meta.showStatus === 'PLAYING') {
    if (meta.startAtMs !== null && now >= meta.startAtMs + meta.durationMs) {
      return { showStatus: 'COMPLETED', leaseUntilMs: null };
    }
    if (meta.leaseUntilMs !== null && now > meta.leaseUntilMs) {
      return { showStatus: 'EXPIRED', leaseUntilMs: null };
    }
    if (meta.startAtMs !== null && now >= meta.startAtMs) {
      return { showStatus: 'PLAYING', leaseUntilMs: meta.leaseUntilMs };
    }
  }
  return { showStatus: meta.showStatus, leaseUntilMs: meta.leaseUntilMs };
}

function buildSnapshotPayload(
  meta: EventMetaItem,
  slotItems: readonly SlotClaimItem[],
  now: number,
  extras?: {
    activeMap?: MapVersionItem | null;
    draftMap?: MapDraftItem | null;
    cameraSessionsCount?: number;
  },
) {
  const bySlot = new Map<string, SlotClaimItem>();
  for (const s of slotItems) {
    if (s.status === 'ACTIVE') bySlot.set(s.slot, s);
  }
  const effective = computeEffectiveShowState(meta, now);
  const slots = SLOT_DEFS.map((def) => {
    const p = bySlot.get(def.slot);
    const connected = Boolean(p && now - p.lastSeenAtMs <= PARTICIPANT_STALE_MS);
    const ready = Boolean(
      p &&
      connected &&
      p.readyEpoch === meta.authorityEpoch &&
      p.readyShowVersion === meta.showVersion &&
      p.readyMapVersion === meta.mapVersion,
    );
    const effectiveU = p?.approvedPos ? p.approvedPos.u : def.u;
    const effectiveV = p?.approvedPos ? p.approvedPos.v : def.v;
    return {
      slot: def.slot,
      label: def.label,
      u: effectiveU,
      v: effectiveV,
      zoneId: def.zoneId,
      occupied: Boolean(p),
      participantId: p ? p.participantId : null,
      displayName: p?.displayName ?? null,
      markerId: p ? (p.markerId ?? null) : null,
      approvedPos: p?.approvedPos ?? null,
      positionUpdatedAtMs: p?.approvedPos?.approvedAtMs ?? null,
      positionAssigned: Boolean(p?.approvedPos),
      mappingSource: p?.approvedPos?.mappingSource ?? 'ORIGIN_0_0',
      positionStale: Boolean(p?.positionStale),
      motionState: p?.motionState ?? 'STATIONARY',
      trackingState: p?.trackingState ?? 'normal',
      arCapability: p?.arCapability ?? null,
      connected,
      ready,
      lastSeenAtMs: p ? p.lastSeenAtMs : null,
      syncUncertaintyMs: p ? p.syncUncertaintyMs : null,
    };
  });

  const activeDraft =
    extras?.draftMap && extras.draftMap.draftVersion > meta.mapVersion
      ? extras.draftMap
      : null;

  return {
    mode: 'aws-dynamodb',
    serverNowMs: now,
    eventId: meta.eventId,
    joinCode: meta.joinCode,
    name: meta.name,
    venue: meta.venue,
    eventStatus: meta.status,
    zoneId: meta.zoneId,
    mapVersion: meta.mapVersion,
    registrationEpoch: meta.registrationEpoch ?? 1,
    authorityEpoch: meta.authorityEpoch,
    showVersion: meta.showVersion,
    showStatus: effective.showStatus,
    preparedExpiresAtMs: meta.preparedExpiresAtMs,
    manifest:
      effective.showStatus === 'EXPIRED' || effective.showStatus === 'STOPPED'
        ? meta.manifest
          ? { ...meta.manifest, status: effective.showStatus, leaseUntilMs: 0 }
          : null
        : meta.manifest
          ? { ...meta.manifest, status: effective.showStatus, leaseUntilMs: effective.leaseUntilMs ?? meta.manifest.leaseUntilMs }
          : null,
    startAtMs: meta.startAtMs,
    durationMs: meta.durationMs,
    leaseUntilMs: effective.leaseUntilMs,
    slots,
    occupiedCount: slots.filter((s) => s.occupied).length,
    connectedCount: slots.filter((s) => s.occupied && s.connected).length,
    readyCount: slots.filter((s) => s.ready).length,
    ...(extras?.activeMap !== undefined ? { activeMap: extras.activeMap } : {}),
    ...(extras?.draftMap !== undefined ? { draftMap: activeDraft, hasDraftMap: Boolean(activeDraft) } : {}),
    ...(extras?.cameraSessionsCount !== undefined ? { cameraSessionsCount: extras.cameraSessionsCount } : {}),
    updatedAtMs: meta.updatedAtMs,
  };
}

function allocateFreeMarkerId(existingSlots: readonly SlotClaimItem[]): number | null {
  const used = new Set<number>();
  for (const s of existingSlots) {
    if (s.status === 'ACTIVE' && typeof s.markerId === 'number') {
      used.add(s.markerId);
    }
  }
  for (let id = MIN_ATTENDEE_MARKER_ID; id <= MAX_ATTENDEE_MARKER_ID; id++) {
    if (!used.has(id)) return id;
  }
  return null;
}

async function findActiveCameraSession(
  store: SyncStore,
  eventId: string,
  token: string,
  now: number,
): Promise<CameraSessionItem | null> {
  const tokenHash = hashOpaqueToken(token);
  const sessions = await store.getCameraSessions(eventId);
  for (const s of sessions) {
    if (
      s.status === 'OPEN' &&
      s.expiresAtMs > now &&
      s.cameraTokenHash &&
      constantTimeEqualHex(s.cameraTokenHash, tokenHash)
    ) {
      return s;
    }
  }
  return null;
}

function findActiveGuestSlot(slotItems: readonly SlotClaimItem[], token: string): SlotClaimItem | null {
  const tokenHash = hashOpaqueToken(token);
  for (const s of slotItems) {
    if (s.status === 'ACTIVE' && s.guestTokenHash && constantTimeEqualHex(s.guestTokenHash, tokenHash)) {
      return s;
    }
  }
  return null;
}

function buildOrgEventSummary(meta: EventMetaItem): OrgEventSummaryItem {
  return {
    ...Keys.orgEventSummary(meta.ownerSub, meta.eventId),
    entityType: 'ORG_EVENT',
    eventId: meta.eventId,
    joinCode: meta.joinCode,
    name: meta.name,
    venue: meta.venue,
    status: meta.status,
    createdAtMs: meta.createdAtMs,
    updatedAtMs: meta.updatedAtMs,
  };
}

async function listOwnedEventsWithBackfill(store: SyncStore, ownerSub: string): Promise<OrgEventSummaryItem[]> {
  const cached = await store.listOrgEvents(ownerSub);
  if (cached.length > 0) return cached;
  const scanned = await store.scanOwnerEventsFallback(ownerSub);
  if (scanned.length === 0) return [];
  const summaries = scanned.map(buildOrgEventSummary);
  await Promise.all(summaries.map((s) => store.putOrgEventSummary(ownerSub, s).catch(() => {})));
  return summaries;
}

async function claimOrResumeEventSlot(opts: {
  store: SyncStore;
  meta: EventMetaItem;
  now: number;
  existingPid: string | null;
  existingToken: string | null;
  userSub: string | null;
  displayName: string | null;
}): Promise<{ statusCode: number; payload: Record<string, unknown> }> {
  const { store, meta, now, existingPid, existingToken, userSub, displayName } = opts;
  const existingSlots = await store.getSlots(meta.eventId);

  // Authenticated resume by userSub (persists attendee slot across browsers/phones)
  if (userSub) {
    const userSlot = existingSlots.find((s) => s.status === 'ACTIVE' && s.userSub === userSub);
    if (userSlot) {
      const freshGuestToken = existingToken || crypto.randomBytes(20).toString('base64url');
      const updatedSlot: SlotClaimItem = {
        ...userSlot,
        displayName: displayName || userSlot.displayName || null,
        guestTokenHash: existingToken ? userSlot.guestTokenHash : hashOpaqueToken(freshGuestToken),
        lastSeenAtMs: now,
        expiresAt: Keys.toExpiresAt(now),
      };
      await store.updateSlotConditional(updatedSlot, userSlot.participantId);
      const refreshed = existingSlots.map((s) => (s.slot === updatedSlot.slot ? updatedSlot : s));
      const def = SLOT_DEFS.find((d) => d.slot === updatedSlot.slot)!;
      await store.putUserJoinedEvent({
        ...Keys.userJoinedEvent(userSub, meta.eventId),
        entityType: 'USER_JOINED_EVENT',
        eventId: meta.eventId,
        joinCode: meta.joinCode,
        eventName: meta.name,
        venue: meta.venue,
        participantId: updatedSlot.participantId,
        guestToken: freshGuestToken,
        slot: def.slot,
        markerId: updatedSlot.markerId ?? null,
        joinedAtMs: updatedSlot.joinedAtMs,
        expiresAt: updatedSlot.expiresAt,
      });
      return {
        statusCode: 200,
        payload: {
          eventId: meta.eventId,
          joinCode: meta.joinCode,
          eventName: meta.name,
          venue: meta.venue,
          participantId: updatedSlot.participantId,
          guestToken: freshGuestToken,
          displayName: updatedSlot.displayName ?? null,
          markerId: updatedSlot.markerId ?? null,
          registrationEpoch: updatedSlot.registrationEpoch ?? (meta.registrationEpoch ?? 1),
          slot: def.slot,
          label: def.label,
          u: updatedSlot.approvedPos?.u ?? def.u,
          v: updatedSlot.approvedPos?.v ?? def.v,
          zoneId: def.zoneId,
          rejoined: true,
          snapshot: buildSnapshotPayload(meta, refreshed, now),
        },
      };
    }
  }

  // Safe idempotent guest repeat join preserves exact assigned slot
  if (existingPid && existingToken) {
    const matchSlot = existingSlots.find((s) => s.status === 'ACTIVE' && s.participantId === existingPid);
    if (matchSlot && constantTimeEqualHex(matchSlot.guestTokenHash, hashOpaqueToken(existingToken))) {
      const updatedSlot: SlotClaimItem = {
        ...matchSlot,
        displayName: displayName || matchSlot.displayName || null,
        lastSeenAtMs: now,
        expiresAt: Keys.toExpiresAt(now),
      };
      await store.updateSlotConditional(updatedSlot, existingPid);
      const refreshed = existingSlots.map((s) => (s.slot === updatedSlot.slot ? updatedSlot : s));
      const def = SLOT_DEFS.find((d) => d.slot === updatedSlot.slot)!;
      return {
        statusCode: 200,
        payload: {
          eventId: meta.eventId,
          joinCode: meta.joinCode,
          eventName: meta.name,
          venue: meta.venue,
          participantId: existingPid,
          guestToken: existingToken,
          displayName: updatedSlot.displayName ?? null,
          markerId: matchSlot.markerId ?? null,
          registrationEpoch: matchSlot.registrationEpoch ?? (meta.registrationEpoch ?? 1),
          slot: def.slot,
          label: def.label,
          u: matchSlot.approvedPos?.u ?? def.u,
          v: matchSlot.approvedPos?.v ?? def.v,
          zoneId: def.zoneId,
          rejoined: true,
          snapshot: buildSnapshotPayload(meta, refreshed, now),
        },
      };
    }
  }

  // Atomic conditional claim across TL -> TR -> BL -> BR, reclaiming >60s dead sessions if full
  const occupied = new Set(existingSlots.filter((s) => s.status === 'ACTIVE').map((s) => s.slot));
  const orderedCandidates: { def: (typeof SLOT_DEFS)[number]; prevPid: string | null }[] = [
    ...SLOT_DEFS.filter((def) => !occupied.has(def.slot)).map((def) => ({ def, prevPid: null })),
    ...existingSlots
      .filter((s) => s.status === 'ACTIVE' && now - s.lastSeenAtMs > 60_000)
      .sort((a, b) => a.lastSeenAtMs - b.lastSeenAtMs)
      .map((s) => ({ def: SLOT_DEFS.find((d) => d.slot === s.slot)!, prevPid: s.participantId })),
  ];
  for (const candidate of orderedCandidates) {
    const { def, prevPid } = candidate;
    const participantId = `p_${crypto.randomBytes(8).toString('hex')}`;
    const guestToken = crypto.randomBytes(20).toString('base64url');
    const markerId = allocateFreeMarkerId(
      prevPid ? existingSlots.filter((s) => s.participantId !== prevPid) : existingSlots,
    );
    const registrationEpoch = meta.registrationEpoch ?? 1;
    const claim: SlotClaimItem = {
      ...Keys.slot(meta.eventId, def.slot),
      entityType: 'SLOT',
      eventId: meta.eventId,
      slot: def.slot,
      u: def.u,
      v: def.v,
      zoneId: def.zoneId,
      status: 'ACTIVE',
      participantId,
      userSub,
      displayName,
      markerId,
      registrationEpoch,
      approvedPos: null,
      positionStale: false,
      guestTokenHash: hashOpaqueToken(guestToken),
      joinedAtMs: now,
      lastSeenAtMs: now,
      readyEpoch: null,
      readyShowVersion: null,
      readyMapVersion: null,
      syncUncertaintyMs: null,
      expiresAt: Keys.toExpiresAt(now),
    };
    try {
      await store.claimSlotConditional(claim, prevPid);
      if (userSub) {
        await store.putUserJoinedEvent({
          ...Keys.userJoinedEvent(userSub, meta.eventId),
          entityType: 'USER_JOINED_EVENT',
          eventId: meta.eventId,
          joinCode: meta.joinCode,
          eventName: meta.name,
          venue: meta.venue,
          participantId,
          guestToken,
          slot: def.slot,
          markerId,
          joinedAtMs: now,
          expiresAt: claim.expiresAt,
        });
      }
      const latestSlots = await store.getSlots(meta.eventId);
      return {
        statusCode: 201,
        payload: {
          eventId: meta.eventId,
          joinCode: meta.joinCode,
          eventName: meta.name,
          venue: meta.venue,
          participantId,
          guestToken,
          displayName,
          markerId,
          registrationEpoch,
          slot: def.slot,
          label: def.label,
          u: def.u,
          v: def.v,
          zoneId: def.zoneId,
          rejoined: false,
          snapshot: buildSnapshotPayload(meta, latestSlots, now),
        },
      };
    } catch (err) {
      if (err instanceof ConditionalCheckFailedError) continue;
      throw err;
    }
  }

  return {
    statusCode: 409,
    payload: {
      error: 'EVENT_FULL',
      message: 'All 4 positions (TL, TR, BL, BR) are currently occupied.',
      totalSlots: SLOT_DEFS.length,
    },
  };
}

export function createHttpHandler(deps: HandlerDeps) {
  return async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> => {
    const method = (event.requestContext?.http?.method ?? 'GET').toUpperCase();
    const rawPath = event.rawPath ?? event.requestContext?.http?.path ?? '/health';
    const pathname = rawPath.replace(/\/+$/, '') || '/';
    const now = deps.nowFn();

    if (method === 'OPTIONS') {
      return {
        statusCode: 204,
        headers: getCorsHeaders(event, deps.allowedOrigins),
        body: '',
      };
    }

    try {
      // GET /health (public — preserved backwards-compatible exact body)
      if (method === 'GET' && pathname === '/health') {
        return jsonResponse(event, deps, 200, { status: 'healthy' });
      }

      // GET /time (public NTP-style server receive/send timestamps)
      if (method === 'GET' && pathname === '/time') {
        const t2 = deps.nowFn();
        const t3 = deps.nowFn();
        return jsonResponse(event, deps, 200, { serverRecvMs: t2, serverSendMs: t3 });
      }

      // POST /events/resolve (public strict code resolution — never substitutes another event)
      if (method === 'POST' && pathname === '/events/resolve') {
        const body = parseBody(event);
        const code = normalizeCode(body['code'] ?? body['joinCode']);
        if (!isValidJoinCode(code)) {
          return jsonResponse(event, deps, 400, { error: 'INVALID_CODE', message: 'Enter a valid event code.' });
        }
        const index = await deps.store.getCodeIndex(code);
        if (!index) {
          return jsonResponse(event, deps, 404, { error: 'EVENT_NOT_FOUND', message: `No live event matches code "${code}".` });
        }
        const meta = await deps.store.getEventMeta(index.eventId);
        if (!meta) {
          return jsonResponse(event, deps, 404, { error: 'EVENT_NOT_FOUND', message: `No live event matches code "${code}".` });
        }
        if (meta.status !== 'OPEN') {
          return jsonResponse(event, deps, 403, { error: 'EVENT_CLOSED', message: `Event "${meta.name}" is ${meta.status}.`, eventStatus: meta.status });
        }
        const slots = await deps.store.getSlots(meta.eventId);
        const occupied = slots.filter((s) => s.status === 'ACTIVE').length;
        return jsonResponse(event, deps, 200, {
          eventId: meta.eventId,
          joinCode: meta.joinCode,
          name: meta.name,
          venue: meta.venue,
          status: meta.status,
          zoneId: meta.zoneId,
          mapVersion: meta.mapVersion,
          showVersion: meta.showVersion,
          authorityEpoch: meta.authorityEpoch,
          slotsAvailable: Math.max(0, SLOT_DEFS.length - occupied),
          totalSlots: SLOT_DEFS.length,
        });
      }

      // GET /me (Cognito JWT — any signed-in participant or organizer account)
      if (method === 'GET' && pathname === '/me') {
        const user = getAuthenticatedUser(event);
        if (!user) {
          return jsonResponse(event, deps, 403, { error: 'AUTH_REQUIRED', message: 'Sign in with Cognito first.' });
        }
        let profile = await deps.store.getUserProfile(user.sub);
        if (!profile) {
          profile = {
            ...Keys.userProfile(user.sub),
            entityType: 'USER_PROFILE',
            sub: user.sub,
            email: user.email,
            displayName: user.name,
            role: user.role,
            createdAtMs: now,
            updatedAtMs: now,
          };
          await deps.store.putUserProfile(profile);
        }
        const rawJoined = await deps.store.listUserJoinedEvents(user.sub);
        const joinedEvents: UserJoinedEventItem[] = [];
        for (const je of rawJoined) {
          const slot = await deps.store.getSlot(je.eventId, je.slot);
          if (slot && slot.status === 'ACTIVE' && slot.participantId === je.participantId) {
            joinedEvents.push(je);
          } else {
            await deps.store.deleteUserJoinedEvent(user.sub, je.eventId).catch(() => {});
          }
        }
        const organizedEvents = user.role === 'organizer'
          ? await listOwnedEventsWithBackfill(deps.store, user.sub)
          : [];
        return jsonResponse(event, deps, 200, {
          profile: {
            sub: profile.sub,
            email: profile.email || user.email,
            displayName: profile.displayName || user.name,
            role: user.role,
            groups: user.groups,
            updatedAtMs: profile.updatedAtMs,
          },
          joinedEvents,
          organizedEvents,
        });
      }

      // PUT /me (Cognito JWT — update signed-in user's displayName)
      if (method === 'PUT' && pathname === '/me') {
        const user = getAuthenticatedUser(event);
        if (!user) {
          return jsonResponse(event, deps, 403, { error: 'AUTH_REQUIRED', message: 'Sign in with Cognito first.' });
        }
        const body = parseBody(event);
        const displayName = String(body['displayName'] ?? '').trim().slice(0, 50);
        if (displayName.length < 2) {
          return jsonResponse(event, deps, 400, { error: 'INVALID_DISPLAY_NAME', message: 'Display name must be at least 2 characters.' });
        }
        const existing = await deps.store.getUserProfile(user.sub);
        const profile: UserProfileItem = {
          ...Keys.userProfile(user.sub),
          entityType: 'USER_PROFILE',
          sub: user.sub,
          email: existing?.email || user.email,
          displayName,
          role: user.role,
          createdAtMs: existing?.createdAtMs ?? now,
          updatedAtMs: now,
        };
        await deps.store.putUserProfile(profile);
        return jsonResponse(event, deps, 200, {
          ok: true,
          profile: {
            sub: profile.sub,
            email: profile.email,
            displayName: profile.displayName,
            role: user.role,
            groups: user.groups,
            updatedAtMs: profile.updatedAtMs,
          },
        });
      }

      // GET /events (Cognito organizer JWT ONLY — returns caller's own events)
      if (method === 'GET' && pathname === '/events') {
        const org = getOrganizerIdentity(event);
        if (!org) {
          return jsonResponse(event, deps, 403, { error: 'ORGANIZER_AUTH_REQUIRED', message: 'Verified Cognito organizer JWT required.' });
        }
        const events = await listOwnedEventsWithBackfill(deps.store, org.sub);
        return jsonResponse(event, deps, 200, { events });
      }

      // POST /events (Cognito JWT organizer group ONLY)
      if (method === 'POST' && pathname === '/events') {
        const org = getOrganizerIdentity(event);
        if (!org) {
          return jsonResponse(event, deps, 403, { error: 'ORGANIZER_AUTH_REQUIRED', message: 'Verified Cognito organizer JWT required.' });
        }
        const body = parseBody(event);
        const joinCode = normalizeCode(body['joinCode']);
        if (!isValidJoinCode(joinCode)) {
          return jsonResponse(event, deps, 400, { error: 'INVALID_CODE', message: 'Join code must be 3-24 alphanumeric characters.' });
        }
        const requestedId = typeof body['eventId'] === 'string' && body['eventId'].trim()
          ? body['eventId'].trim()
          : `evt_${crypto.randomBytes(6).toString('hex')}`;
        if (!isValidEventId(requestedId)) {
          return jsonResponse(event, deps, 400, { error: 'INVALID_EVENT_ID' });
        }
        const status = body['status'] === 'CLOSED' || body['status'] === 'DRAFT' ? body['status'] : 'OPEN';
        const expiresAt = Keys.toExpiresAt(now);
        const meta: EventMetaItem = {
          ...Keys.eventMeta(requestedId),
          entityType: 'EVENT',
          eventId: requestedId,
          joinCode,
          name: String(body['name'] || 'OptiCrowd Winter Event').slice(0, 80),
          venue: String(body['venue'] || 'Main Hall').slice(0, 80),
          ownerSub: org.sub,
          status,
          zoneId: 'ZONE_A',
          mapVersion: 1,
          authorityEpoch: 0,
          showVersion: 0,
          showStatus: 'IDLE',
          preparedExpiresAtMs: null,
          preparedEpoch: null,
          preparedShowVersion: null,
          preparedMapVersion: null,
          manifest: null,
          startAtMs: null,
          durationMs: 0,
          leaseUntilMs: null,
          createdAtMs: now,
          updatedAtMs: now,
          expiresAt,
        };
        try {
          await deps.store.createEventTransactional(meta, {
            ...Keys.codeIndex(joinCode),
            entityType: 'CODE_INDEX',
            joinCode,
            eventId: requestedId,
            expiresAt,
          });
          await deps.store.putOrgEventSummary(org.sub, buildOrgEventSummary(meta)).catch(() => {});
        } catch (err) {
          if (err instanceof ConditionalCheckFailedError) {
            return jsonResponse(event, deps, 409, { error: 'CODE_OR_EVENT_IN_USE', message: 'Event ID or join code already exists.' });
          }
          throw err;
        }
        return jsonResponse(event, deps, 201, buildSnapshotPayload(meta, [], now));
      }

      // Event-scoped routes: /events/{eventId}/...
      const match = /^\/events\/([^/]+)(?:\/(.+))?$/.exec(pathname);
      if (match) {
        const eventId = decodeURIComponent(match[1]!);
        const sub = match[2] ?? '';
        if (!isValidEventId(eventId)) {
          return jsonResponse(event, deps, 400, { error: 'INVALID_EVENT_ID' });
        }
        const meta = await deps.store.getEventMeta(eventId);
        if (!meta) {
          return jsonResponse(event, deps, 404, { error: 'EVENT_NOT_FOUND', message: `Unknown eventId "${eventId}".` });
        }

        // PATCH /events/{eventId} (Cognito organizer + owner check)
        if (method === 'PATCH' && sub === '') {
          const org = getOrganizerIdentity(event);
          if (!org || !isEventOwner(org, meta.ownerSub)) {
            return jsonResponse(event, deps, 403, { error: 'ORGANIZER_OWNER_REQUIRED' });
          }
          const body = parseBody(event);
          const oldCode = meta.joinCode;
          let nextCode = oldCode;
          if (body['joinCode'] !== undefined) {
            nextCode = normalizeCode(body['joinCode']);
            if (!isValidJoinCode(nextCode)) {
              return jsonResponse(event, deps, 400, { error: 'INVALID_CODE' });
            }
          }
          const nextMeta: EventMetaItem = {
            ...meta,
            joinCode: nextCode,
            name: body['name'] !== undefined ? String(body['name']).slice(0, 80) : meta.name,
            venue: body['venue'] !== undefined ? String(body['venue']).slice(0, 80) : meta.venue,
            status:
              body['status'] === 'OPEN' || body['status'] === 'CLOSED' || body['status'] === 'DRAFT'
                ? body['status']
                : meta.status,
            updatedAtMs: now,
            expiresAt: Keys.toExpiresAt(now),
          };
          const newCodeItem =
            nextCode !== oldCode
              ? {
                  ...Keys.codeIndex(nextCode),
                  entityType: 'CODE_INDEX' as const,
                  joinCode: nextCode,
                  eventId,
                  expiresAt: nextMeta.expiresAt,
                }
              : null;
          try {
            await deps.store.updateEventTransactional(nextMeta, oldCode, newCodeItem);
            await deps.store.putOrgEventSummary(org.sub, buildOrgEventSummary(nextMeta)).catch(() => {});
          } catch (err) {
            if (err instanceof ConditionalCheckFailedError) {
              return jsonResponse(event, deps, 409, { error: 'CODE_IN_USE', message: 'Join code already used or ownership conflict.' });
            }
            throw err;
          }
          const slots = await deps.store.getSlots(eventId);
          return jsonResponse(event, deps, 200, buildSnapshotPayload(nextMeta, slots, now));
        }

        // POST /events/{eventId}/join (atomic TL/TR/BL/BR slot claim; idempotent repeat join)
        if (method === 'POST' && sub === 'join') {
          const body = parseBody(event);
          const code = normalizeCode(body['code'] ?? body['joinCode']);
          if (code && code !== meta.joinCode) {
            return jsonResponse(event, deps, 403, { error: 'CODE_MISMATCH', message: 'Join code does not match this event.' });
          }
          if (meta.status !== 'OPEN') {
            return jsonResponse(event, deps, 403, { error: 'EVENT_CLOSED', message: `Event is ${meta.status}.` });
          }
          const bearer = extractBearerToken(event);
          const existingPid = typeof body['participantId'] === 'string' ? body['participantId'] : null;
          const existingToken = typeof body['guestToken'] === 'string' ? body['guestToken'] : bearer;
          const rawDisplay = typeof body['displayName'] === 'string' ? body['displayName'].trim().slice(0, 32) : '';
          const res = await claimOrResumeEventSlot({
            store: deps.store,
            meta,
            now,
            existingPid,
            existingToken,
            userSub: null,
            displayName: rawDisplay || null,
          });
          return jsonResponse(event, deps, res.statusCode, res.payload);
        }

        // POST /events/{eventId}/leave (deliberate Exit — releases slot & revokes guest token)
        if (method === 'POST' && sub === 'leave') {
          const bearer = extractBearerToken(event);
          if (!bearer) return jsonResponse(event, deps, 403, { error: 'GUEST_AUTH_REQUIRED' });
          const slots = await deps.store.getSlots(eventId);
          const guestSlot = findActiveGuestSlot(slots, bearer);
          if (!guestSlot) return jsonResponse(event, deps, 403, { error: 'GUEST_AUTH_REQUIRED' });
          await deps.store.releaseSlotConditional(eventId, guestSlot.slot, guestSlot.participantId, now, Keys.toExpiresAt(now));
          if (guestSlot.userSub) {
            await deps.store.deleteUserJoinedEvent(guestSlot.userSub, eventId).catch(() => {});
          }
          return jsonResponse(event, deps, 200, { ok: true, releasedSlot: guestSlot.slot });
        }

        // GET /events/{eventId}/snapshot (consistent read; organizer owner OR active guest token)
        if (method === 'GET' && sub === 'snapshot') {
          const slots = await deps.store.getSlots(eventId);
          const org = getOrganizerIdentity(event);
          if (org && isEventOwner(org, meta.ownerSub)) {
            return jsonResponse(event, deps, 200, buildSnapshotPayload(meta, slots, now));
          }
          const bearer = extractBearerToken(event);
          if (!bearer) {
            return jsonResponse(event, deps, 403, { error: 'SESSION_AUTH_REQUIRED' });
          }
          const guestSlot = findActiveGuestSlot(slots, bearer);
          if (!guestSlot) {
            return jsonResponse(event, deps, 403, { error: 'SESSION_REVOKED', message: 'Your slot session is no longer active. Please rejoin.' });
          }
          // Throttle presence writes to every 5s (cuts DynamoDB WCU ~90% while keeping 15s staleness accurate)
          let refreshed = slots;
          if (now - guestSlot.lastSeenAtMs >= 5_000) {
            const touched: SlotClaimItem = { ...guestSlot, lastSeenAtMs: now, expiresAt: Keys.toExpiresAt(now) };
            await deps.store.updateSlotConditional(touched, guestSlot.participantId).catch(() => {});
            refreshed = slots.map((s) => (s.slot === touched.slot ? touched : s));
          }
          return jsonResponse(event, deps, 200, buildSnapshotPayload(meta, refreshed, now));
        }

        // POST /events/{eventId}/ready (guest ACK for exact prepared version)
        if (method === 'POST' && sub === 'ready') {
          const bearer = extractBearerToken(event);
          if (!bearer) return jsonResponse(event, deps, 403, { error: 'GUEST_AUTH_REQUIRED' });
          const slots = await deps.store.getSlots(eventId);
          const guestSlot = findActiveGuestSlot(slots, bearer);
          if (!guestSlot) return jsonResponse(event, deps, 403, { error: 'SESSION_REVOKED' });
          const body = parseBody(event);
          const e = Number(body['epoch']);
          const s = Number(body['showVersion']);
          const m = Number(body['mapVersion']);
          if (e !== meta.authorityEpoch || s !== meta.showVersion || m !== meta.mapVersion) {
            return jsonResponse(event, deps, 409, {
              error: 'VERSION_MISMATCH',
              expected: { epoch: meta.authorityEpoch, showVersion: meta.showVersion, mapVersion: meta.mapVersion },
            });
          }
          const updated: SlotClaimItem = {
            ...guestSlot,
            lastSeenAtMs: now,
            readyEpoch: e,
            readyShowVersion: s,
            readyMapVersion: m,
            syncUncertaintyMs: Number.isFinite(Number(body['uncertaintyMs'])) ? Number(body['uncertaintyMs']) : null,
            expiresAt: Keys.toExpiresAt(now),
          };
          await deps.store.updateSlotConditional(updated, guestSlot.participantId);
          const refreshed = slots.map((it) => (it.slot === updated.slot ? updated : it));
          return jsonResponse(event, deps, 200, { ok: true, slot: updated.slot, snapshot: buildSnapshotPayload(meta, refreshed, now) });
        }

        // POST /events/{eventId}/pose (qualitative IMU motion guard & tracking telemetry; guest token scoped)
        if (method === 'POST' && sub === 'pose') {
          const bearer = extractBearerToken(event);
          if (!bearer) return jsonResponse(event, deps, 403, { error: 'GUEST_AUTH_REQUIRED' });
          const slots = await deps.store.getSlots(eventId);
          const guestSlot = findActiveGuestSlot(slots, bearer);
          if (!guestSlot) return jsonResponse(event, deps, 403, { error: 'SESSION_REVOKED' });
          const body = parseBody(event);
          const seq = body['seq'] !== undefined ? Number(body['seq']) : null;
          if (seq !== null) {
            if (!Number.isInteger(seq) || seq <= (guestSlot.lastPoseSeq ?? 0)) {
              return jsonResponse(event, deps, 409, {
                error: 'STALE_POSE_SEQ',
                expectedGreaterThan: guestSlot.lastPoseSeq ?? 0,
              });
            }
          }
          const rawMotion = String(body['motionState'] ?? 'STATIONARY').toUpperCase();
          const motionState: NonNullable<SlotClaimItem['motionState']> =
            rawMotion === 'ROTATING' || rawMotion === 'TRANSLATING' || rawMotion === 'SHAKE'
              ? rawMotion
              : 'STATIONARY';
          const rawTrack = String(body['trackingState'] ?? 'normal').toLowerCase();
          const trackingState: NonNullable<SlotClaimItem['trackingState']> =
            rawTrack === 'limited' || rawTrack === 'lost' ? rawTrack : 'normal';
          const movedSignificantly =
            Boolean(body['positionStale']) ||
            motionState === 'TRANSLATING' ||
            motionState === 'SHAKE' ||
            trackingState === 'lost';
          const positionStale = movedSignificantly ? true : Boolean(guestSlot.positionStale);
          const arCapability =
            typeof body['arCapability'] === 'string' && body['arCapability'].trim()
              ? body['arCapability'].trim().slice(0, 40)
              : guestSlot.arCapability ?? null;

          // Update participant's normalized stage position immediately (even straight after QR join at (0,0))
          let nextApprovedPos = guestSlot.approvedPos ?? null;
          let stepPositionUpdated = false;
          const ALLOWED_POSE_SOURCES = new Set([
            'ARCORE_VIO',
            'STEP_IMU_TRACKED',
            'GEO_RELATIVE',
            'WEB_SENSOR_TRACKED',
            'MANUAL_LIVE',
          ]);
          const rawSource = String(body['mappingSource'] ?? '').trim();
          const mappingSource = ALLOWED_POSE_SOURCES.has(rawSource) ? rawSource : 'STEP_IMU_TRACKED';
          const curU = guestSlot.approvedPos?.u ?? guestSlot.u ?? 0;
          const curV = guestSlot.approvedPos?.v ?? guestSlot.v ?? 0;

          let nextU: number | null = null;
          let nextV: number | null = null;
          if (body['u'] !== undefined && body['v'] !== undefined) {
            const rawU = Number(body['u']);
            const rawV = Number(body['v']);
            if (Number.isFinite(rawU) && Number.isFinite(rawV) && rawU >= 0 && rawU <= 1 && rawV >= 0 && rawV <= 1) {
              nextU = Math.round(rawU * 1000) / 1000;
              nextV = Math.round(rawV * 1000) / 1000;
            }
          } else if (body['deltaU'] !== undefined && body['deltaV'] !== undefined) {
            const du = Number(body['deltaU']);
            const dv = Number(body['deltaV']);
            if (Number.isFinite(du) && Number.isFinite(dv) && Math.abs(du) <= 1 && Math.abs(dv) <= 1) {
              const baseU = !guestSlot.approvedPos && curU <= 0.015 && curV <= 0.015 ? 0.5 : curU;
              const baseV = !guestSlot.approvedPos && curU <= 0.015 && curV <= 0.015 ? 0.5 : curV;
              nextU = Math.round(Math.min(1, Math.max(0, baseU + du)) * 1000) / 1000;
              nextV = Math.round(Math.min(1, Math.max(0, baseV + dv)) * 1000) / 1000;
            }
          }

          if (nextU !== null && nextV !== null) {
            nextApprovedPos = {
              participantId: guestSlot.participantId,
              markerId: guestSlot.markerId ?? null,
              u: nextU,
              v: nextV,
              mappingSource,
              uncertainty: Number.isFinite(Number(body['uncertainty']))
                ? Math.min(1, Math.max(0.005, Number(body['uncertainty'])))
                : 0.05,
              approvedAtMs: now,
            };
            stepPositionUpdated = true;
          }

          const finalPositionStale = stepPositionUpdated ? false : positionStale;
          const updated: SlotClaimItem = {
            ...guestSlot,
            approvedPos: nextApprovedPos,
            motionState,
            trackingState,
            positionStale: finalPositionStale,
            arCapability,
            lastPoseSeq: seq ?? guestSlot.lastPoseSeq ?? null,
            lastPoseAtMs: now,
            lastSeenAtMs: now,
            expiresAt: Keys.toExpiresAt(now),
          };
          await deps.store.updateSlotConditional(updated, guestSlot.participantId);
          const refreshed = slots.map((it) => (it.slot === updated.slot ? updated : it));
          return jsonResponse(event, deps, 200, {
            ok: true,
            slot: updated.slot,
            positionStale: finalPositionStale,
            motionState,
            trackingState,
            mappingSource: nextApprovedPos?.mappingSource ?? 'ORIGIN_0_0',
            u: nextApprovedPos?.u ?? updated.u,
            v: nextApprovedPos?.v ?? updated.v,
            snapshot: buildSnapshotPayload(meta, refreshed, now),
          });
        }

        // GET /events/{eventId}/organizer/snapshot (Cognito JWT authorizer pgck8e + owner check)
        if (method === 'GET' && sub === 'organizer/snapshot') {
          const org = getOrganizerIdentity(event);
          if (!org || !isEventOwner(org, meta.ownerSub)) {
            return jsonResponse(event, deps, 403, { error: 'ORGANIZER_OWNER_REQUIRED' });
          }
          const [slots, draftMap, activeMap, sessions] = await Promise.all([
            deps.store.getSlots(eventId),
            deps.store.getMapDraft(eventId),
            meta.mapVersion > 1 ? deps.store.getMapVersion(eventId, meta.mapVersion) : Promise.resolve(null),
            deps.store.getCameraSessions(eventId),
          ]);
          const openSessions = sessions.filter((s) => s.status === 'OPEN' && s.expiresAtMs > now).length;
          await deps.store.putOrgEventSummary(org.sub, buildOrgEventSummary(meta)).catch(() => {});
          return jsonResponse(
            event,
            deps,
            200,
            buildSnapshotPayload(meta, slots, now, { activeMap, draftMap, cameraSessionsCount: openSessions }),
          );
        }

        // POST /events/{eventId}/camera-sessions (Cognito JWT authorizer pgck8e + owner check)
        if (method === 'POST' && sub === 'camera-sessions') {
          const org = getOrganizerIdentity(event);
          if (!org || !isEventOwner(org, meta.ownerSub)) {
            return jsonResponse(event, deps, 403, { error: 'ORGANIZER_OWNER_REQUIRED' });
          }
          const body = parseBody(event);
          const sessionId = `cam_${crypto.randomBytes(6).toString('hex')}`;
          const pairingCode = crypto.randomBytes(9).toString('base64url');
          const pairingCodeHash = hashOpaqueToken(pairingCode);
          const expiresAtMs = now + CAMERA_SESSION_TTL_MS;
          const item: CameraSessionItem = {
            ...Keys.cameraSession(eventId, sessionId),
            entityType: 'CAMERA_SESSION',
            eventId,
            sessionId,
            zoneId: String(body['zoneId'] || meta.zoneId).slice(0, 32),
            registrationEpoch: meta.registrationEpoch ?? 1,
            pairingCodeHash,
            pairingUsed: false,
            cameraTokenHash: '',
            status: 'OPEN',
            createdAtMs: now,
            expiresAtMs,
            lastScanAtMs: null,
            lastSeq: 0,
            expiresAt: Keys.toExpiresAt(now, Math.ceil(CAMERA_SESSION_TTL_MS / 1000) + 3600),
          };
          await deps.store.putCameraSession(item);
          return jsonResponse(event, deps, 201, {
            eventId,
            sessionId,
            zoneId: item.zoneId,
            registrationEpoch: item.registrationEpoch,
            pairingCode,
            expiresAtMs,
            status: 'OPEN',
          });
        }

        // POST /events/{eventId}/camera-sessions/{sessionId}/pair (atomic single-use code exchange)
        const pairMatch = /^camera-sessions\/([^/]+)\/pair$/.exec(sub);
        if (method === 'POST' && pairMatch) {
          const sid = decodeURIComponent(pairMatch[1]!);
          const sess = await deps.store.getCameraSession(eventId, sid);
          if (!sess || sess.status !== 'OPEN' || sess.expiresAtMs <= now) {
            return jsonResponse(event, deps, 404, { error: 'CAMERA_SESSION_INVALID', message: 'Camera session missing or expired.' });
          }
          if (sess.pairingUsed) {
            return jsonResponse(event, deps, 409, { error: 'PAIRING_CODE_USED', message: 'Single-use pairing code was already redeemed.' });
          }
          const body = parseBody(event);
          const provided = String(body['pairingCode'] ?? '');
          const providedHash = hashOpaqueToken(provided);
          if (!provided || !constantTimeEqualHex(providedHash, sess.pairingCodeHash)) {
            return jsonResponse(event, deps, 403, { error: 'INVALID_PAIRING_CODE' });
          }
          const cameraToken = `camtok_${crypto.randomBytes(20).toString('base64url')}`;
          try {
            await deps.store.pairCameraSessionConditional(
              eventId,
              sid,
              providedHash,
              hashOpaqueToken(cameraToken),
              now,
            );
          } catch (err) {
            if (err instanceof ConditionalCheckFailedError) {
              return jsonResponse(event, deps, 409, { error: 'PAIRING_CODE_USED', message: 'Single-use pairing code was already redeemed.' });
            }
            throw err;
          }
          return jsonResponse(event, deps, 200, {
            eventId,
            sessionId: sess.sessionId,
            zoneId: sess.zoneId,
            registrationEpoch: sess.registrationEpoch,
            cameraToken,
            expiresAtMs: sess.expiresAtMs,
            eventName: meta.name,
            joinCode: meta.joinCode,
          });
        }

        // POST /events/{eventId}/camera-sessions/{sessionId}/close (paired camera token OR organizer JWT)
        const closeMatch = /^camera-sessions\/([^/]+)\/close$/.exec(sub);
        if (method === 'POST' && closeMatch) {
          const sid = decodeURIComponent(closeMatch[1]!);
          const org = getOrganizerIdentity(event);
          const isOrg = Boolean(org && isEventOwner(org, meta.ownerSub));
          if (!isOrg) {
            const bearer = extractBearerToken(event);
            const cam = bearer ? await findActiveCameraSession(deps.store, eventId, bearer, now) : null;
            if (!cam || cam.sessionId !== sid) {
              return jsonResponse(event, deps, 403, { error: 'CAMERA_OR_ORGANIZER_AUTH_REQUIRED' });
            }
          }
          await deps.store.closeCameraSession(eventId, sid);
          return jsonResponse(event, deps, 200, { ok: true, sessionId: sid, status: 'CLOSED' });
        }

        // GET /events/{eventId}/markers (paired camera token OR organizer JWT)
        if (method === 'GET' && sub === 'markers') {
          const org = getOrganizerIdentity(event);
          const isOrg = Boolean(org && isEventOwner(org, meta.ownerSub));
          if (!isOrg) {
            const bearer = extractBearerToken(event);
            const cam = bearer ? await findActiveCameraSession(deps.store, eventId, bearer, now) : null;
            if (!cam) return jsonResponse(event, deps, 403, { error: 'CAMERA_OR_ORGANIZER_AUTH_REQUIRED' });
          }
          const slots = await deps.store.getSlots(eventId);
          const markers = slots
            .filter((s) => s.status === 'ACTIVE')
            .map((p) => ({
              eventId,
              zoneId: p.zoneId,
              registrationEpoch: p.registrationEpoch ?? (meta.registrationEpoch ?? 1),
              markerId: p.markerId ?? null,
              participantId: p.participantId,
              slot: p.slot,
              joinedAtMs: p.joinedAtMs,
              connected: now - p.lastSeenAtMs <= PARTICIPANT_STALE_MS,
              approvedPos: p.approvedPos ?? null,
            }));
          return jsonResponse(event, deps, 200, {
            eventId,
            zoneId: meta.zoneId,
            registrationEpoch: meta.registrationEpoch ?? 1,
            reservedAnchorIds: RESERVED_ANCHOR_IDS,
            markers,
          });
        }

        // POST /events/{eventId}/maps/observations (paired camera token; strict validation + idempotency)
        if (method === 'POST' && sub === 'maps/observations') {
          const org = getOrganizerIdentity(event);
          const isOrg = Boolean(org && isEventOwner(org, meta.ownerSub));
          let authorizedCam: CameraSessionItem | null = null;
          if (!isOrg) {
            const bearer = extractBearerToken(event);
            authorizedCam = bearer ? await findActiveCameraSession(deps.store, eventId, bearer, now) : null;
            if (!authorizedCam) return jsonResponse(event, deps, 403, { error: 'CAMERA_OR_ORGANIZER_AUTH_REQUIRED' });
          }
          const batch = parseBody(event);
          const sid = String(batch['cameraSessionId'] ?? authorizedCam?.sessionId ?? '');
          const sess = await deps.store.getCameraSession(eventId, sid);
          if (!sess || sess.status !== 'OPEN' || sess.expiresAtMs <= now) {
            return jsonResponse(event, deps, 403, { error: 'CAMERA_SESSION_INVALID', message: 'Camera session is closed or expired.' });
          }
          if (authorizedCam && authorizedCam.sessionId !== sid) {
            return jsonResponse(event, deps, 403, { error: 'SESSION_MISMATCH' });
          }

          const existingDraft = await deps.store.getMapDraft(eventId);
          const idemKey = typeof batch['idempotencyKey'] === 'string' ? batch['idempotencyKey'] : '';
          if (idemKey && existingDraft?.processedIdempotencyKeys.includes(idemKey)) {
            return jsonResponse(event, deps, 200, {
              ok: true,
              skippedDuplicateBatch: true,
              draftMap: existingDraft,
            });
          }

          const seq = Number(batch['seq']);
          if (!Number.isInteger(seq) || seq <= sess.lastSeq) {
            return jsonResponse(event, deps, 409, {
              error: 'STALE_CAMERA_SEQ',
              expectedGreaterThan: sess.lastSeq,
            });
          }

          const slots = await deps.store.getSlots(eventId);
          const activeSlots = slots.filter((s) => s.status === 'ACTIVE');
          const markerToPid = new Map<number, string>();
          for (const s of activeSlots) {
            if (typeof s.markerId === 'number') markerToPid.set(s.markerId, s.participantId);
          }

          const detections = Array.isArray(batch['detections']) ? batch['detections'] : [];
          const seenMarkers = new Set<number>();
          const duplicateMarkerIds: number[] = [];
          const unmatchedMarkerIds: number[] = [];
          const warnings: string[] = [];
          const accepted: MapDraftItem['participants'] = {};
          let rejectedCount = Number(batch['rejectedCount']) || 0;

          const cameraMeta = (batch['cameraMeta'] && typeof batch['cameraMeta'] === 'object'
            ? batch['cameraMeta']
            : {}) as Record<string, unknown>;
          const facing = String(cameraMeta['facing'] || 'rear');
          const autoUnmirror = facing === 'front';

          for (const rawDet of detections) {
            if (!rawDet || typeof rawDet !== 'object') {
              rejectedCount += 1;
              continue;
            }
            const d = rawDet as Record<string, unknown>;
            const markerId = Number(d['markerId']);
            const rawU = Number(d['u']);
            const rawV = Number(d['v']);
            const dwellFrames = Number(d['dwellFrames'] ?? 3);
            if (!Number.isInteger(markerId) || markerId < MIN_ATTENDEE_MARKER_ID || markerId > MAX_ATTENDEE_MARKER_ID) {
              rejectedCount += 1;
              continue;
            }
            if (!Number.isFinite(rawU) || !Number.isFinite(rawV) || rawU < 0 || rawU > 1 || rawV < 0 || rawV > 1) {
              rejectedCount += 1;
              continue;
            }
            if (dwellFrames < 3) {
              rejectedCount += 1;
              continue;
            }
            if (seenMarkers.has(markerId)) {
              duplicateMarkerIds.push(markerId);
              delete accepted[markerToPid.get(markerId) ?? ''];
              rejectedCount += 1;
              continue;
            }
            seenMarkers.add(markerId);
            const pid = markerToPid.get(markerId);
            if (!pid) {
              unmatchedMarkerIds.push(markerId);
              rejectedCount += 1;
              continue;
            }
            const u = autoUnmirror ? 1 - rawU : rawU;
            accepted[pid] = {
              participantId: pid,
              markerId,
              u,
              v: rawV,
              apparentAreaRatio: Number.isFinite(Number(d['apparentAreaRatio'])) ? Number(d['apparentAreaRatio']) : 0.005,
              uncertainty: Number.isFinite(Number(d['uncertainty'])) ? Number(d['uncertainty']) : 0.01,
              trackingState: String(d['trackingState'] || 'normal').slice(0, 16),
              mappingSource: 'OPTICAL_PHONE_CAMERA',
              observedAtMs: Number(batch['capturedAtMs']) || now,
            };
          }

          if (duplicateMarkerIds.length > 0) {
            warnings.push(`Duplicate markers rejected: ${duplicateMarkerIds.join(', ')}`);
          }
          if (unmatchedMarkerIds.length > 0) {
            warnings.push(`Unmatched markers ignored: ${unmatchedMarkerIds.join(', ')}`);
          }

          // Check optional reference anchor markers (0..3) for camera shift / drift
          const rawAnchors = Array.isArray(batch['anchors']) ? batch['anchors'] : [];
          const cleanAnchors: { anchorId: number; u: number; v: number }[] = [];
          for (const ra of rawAnchors) {
            if (!ra || typeof ra !== 'object') continue;
            const a = ra as Record<string, unknown>;
            const aid = Number(a['anchorId']);
            const au = Number(a['u']);
            const av = Number(a['v']);
            if (Number.isInteger(aid) && aid >= 0 && aid <= 3 && Number.isFinite(au) && Number.isFinite(av) && au >= 0 && au <= 1 && av >= 0 && av <= 1) {
              cleanAnchors.push({ anchorId: aid, u: au, v: av });
            }
          }
          let anchorDriftDetected = false;
          let nextBaselineAnchors: { anchorId: number; u: number; v: number }[] | null | undefined = undefined;
          if (cleanAnchors.length > 0) {
            const baseline = sess.baselineAnchors ?? null;
            if (!baseline || baseline.length === 0) {
              nextBaselineAnchors = cleanAnchors;
            } else {
              for (const cur of cleanAnchors) {
                const prev = baseline.find((b) => b.anchorId === cur.anchorId);
                if (prev && Math.hypot(cur.u - prev.u, cur.v - prev.v) > 0.025) {
                  anchorDriftDetected = true;
                  break;
                }
              }
              if (anchorDriftDetected) {
                warnings.push('Reference anchor drift detected (>2.5%) — hold camera steady or recalibrate.');
              }
            }
          }

          try {
            await deps.store.updateCameraSessionSeqConditional(eventId, sid, seq, now, nextBaselineAnchors);
          } catch (err) {
            if (err instanceof ConditionalCheckFailedError) {
              return jsonResponse(event, deps, 409, { error: 'STALE_CAMERA_SEQ' });
            }
            throw err;
          }

          const acceptedCount = Object.keys(accepted).length;
          const missingParticipantIds = activeSlots
            .filter((s) => !(s.participantId in accepted))
            .map((s) => s.participantId);
          const processedKeys = [...(existingDraft?.processedIdempotencyKeys ?? []), ...(idemKey ? [idemKey] : [])].slice(-32);

          const draft: MapDraftItem = {
            ...Keys.mapDraft(eventId),
            entityType: 'MAP_DRAFT',
            eventId,
            draftVersion: meta.mapVersion + 1,
            zoneId: sess.zoneId,
            cameraSessionId: sid,
            frame: 'view-normalized',
            capturedAtMs: Number(batch['capturedAtMs']) || now,
            receivedAtMs: now,
            facing,
            expectedCount: activeSlots.length,
            acceptedCount,
            rejectedCount,
            missingParticipantIds,
            unmatchedMarkerIds,
            duplicateMarkerIds,
            processedIdempotencyKeys: processedKeys,
            warnings,
            anchorDriftDetected,
            participants: accepted,
            expiresAt: Keys.toExpiresAt(now),
          };
          await deps.store.putMapDraft(draft);
          return jsonResponse(event, deps, 200, { ok: true, draftMap: draft });
        }

        // GET /events/{eventId}/maps/draft (paired camera token OR organizer JWT)
        if (method === 'GET' && sub === 'maps/draft') {
          const org = getOrganizerIdentity(event);
          const isOrg = Boolean(org && isEventOwner(org, meta.ownerSub));
          if (!isOrg) {
            const bearer = extractBearerToken(event);
            const cam = bearer ? await findActiveCameraSession(deps.store, eventId, bearer, now) : null;
            if (!cam) return jsonResponse(event, deps, 403, { error: 'CAMERA_OR_ORGANIZER_AUTH_REQUIRED' });
          }
          const [rawDraftMap, activeMap] = await Promise.all([
            deps.store.getMapDraft(eventId),
            meta.mapVersion > 1 ? deps.store.getMapVersion(eventId, meta.mapVersion) : Promise.resolve(null),
          ]);
          const draftMap = rawDraftMap && rawDraftMap.draftVersion > meta.mapVersion ? rawDraftMap : null;
          return jsonResponse(event, deps, 200, {
            eventId,
            activeMapVersion: meta.mapVersion,
            activeMap,
            draftMap,
          });
        }

        // POST /events/{eventId}/maps/approve (Cognito JWT organizer + owner check)
        if (method === 'POST' && sub === 'maps/approve') {
          const org = getOrganizerIdentity(event);
          if (!org || !isEventOwner(org, meta.ownerSub)) {
            return jsonResponse(event, deps, 403, { error: 'ORGANIZER_OWNER_REQUIRED' });
          }
          const effective = computeEffectiveShowState(meta, now);
          const body = parseBody(event);
          if ((effective.showStatus === 'COMMITTED' || effective.showStatus === 'PLAYING') && !body['forceBoundary']) {
            return jsonResponse(event, deps, 409, {
              error: 'SHOW_ACTIVE_WAIT_BOUNDARY',
              message: 'Cannot replace active display map during an ongoing show. Stop first or approve at a show boundary.',
            });
          }
          const rawDraftMap = await deps.store.getMapDraft(eventId);
          const validDraft = rawDraftMap && rawDraftMap.draftVersion > meta.mapVersion ? rawDraftMap : null;
          const hasExplicitParticipants = Boolean(body['participants'] && typeof body['participants'] === 'object');
          const incoming = (hasExplicitParticipants
            ? body['participants']
            : validDraft?.participants) as Record<string, Record<string, unknown>> | undefined;
          if (!incoming || Object.keys(incoming).length === 0) {
            return jsonResponse(event, deps, 400, { error: 'NO_MAP_POSITIONS', message: 'No draft or manual positions supplied.' });
          }

          const slots = await deps.store.getSlots(eventId);
          const approvedParticipants: Record<string, ApprovedParticipantPosition> = {};
          for (const s of slots) {
            if (s.status !== 'ACTIVE') continue;
            const def = SLOT_DEFS.find((d) => d.slot === s.slot)!;
            approvedParticipants[s.participantId] = s.approvedPos ?? {
              participantId: s.participantId,
              markerId: s.markerId ?? null,
              u: def.u,
              v: def.v,
              mappingSource: 'ORIGIN_0_0',
              uncertainty: 0.02,
              approvedAtMs: now,
            };
          }
          for (const [pid, raw] of Object.entries(incoming)) {
            const u = Number(raw?.['u']);
            const v = Number(raw?.['v']);
            if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) {
              return jsonResponse(event, deps, 400, { error: 'OUT_OF_BOUNDS_UV', participantId: pid });
            }
            const existingSlot = slots.find((s) => s.status === 'ACTIVE' && s.participantId === pid);
            approvedParticipants[pid] = {
              participantId: pid,
              markerId: typeof raw?.['markerId'] === 'number' ? raw['markerId'] : (existingSlot?.markerId ?? null),
              u,
              v,
              mappingSource: String(raw?.['mappingSource'] || (hasExplicitParticipants ? 'MANUAL_GRID' : 'OPTICAL_PHONE_CAMERA')).slice(0, 32),
              uncertainty: Number.isFinite(Number(raw?.['uncertainty'])) ? Number(raw['uncertainty']) : 0.01,
              approvedAtMs: now,
            };
          }

          const nextMapVersion = meta.mapVersion + 1;
          const updatedSlots: SlotClaimItem[] = [];
          const refreshedSlots = slots.map((s) => {
            if (s.status !== 'ACTIVE') return s;
            const pos = approvedParticipants[s.participantId];
            if (!pos) return s;
            const nextSlot: SlotClaimItem = {
              ...s,
              approvedPos: pos,
              positionStale: false,
              motionState: 'STATIONARY',
              trackingState: 'normal',
              expiresAt: Keys.toExpiresAt(now),
            };
            updatedSlots.push(nextSlot);
            return nextSlot;
          });

          const nextMeta: EventMetaItem = {
            ...meta,
            mapVersion: nextMapVersion,
            ...(effective.showStatus === 'PREPARED'
              ? {
                  showStatus: 'IDLE' as const,
                  preparedExpiresAtMs: null,
                  preparedEpoch: null,
                  preparedShowVersion: null,
                  preparedMapVersion: null,
                }
              : {}),
            updatedAtMs: now,
            expiresAt: Keys.toExpiresAt(now),
          };
          const mapVersionItem: MapVersionItem = {
            ...Keys.mapVersion(eventId, nextMapVersion),
            entityType: 'MAP_VERSION',
            eventId,
            mapVersion: nextMapVersion,
            zoneId: meta.zoneId,
            frame: 'view-normalized',
            approvedAtMs: now,
            approvedBySub: org.sub,
            participants: approvedParticipants,
            expiresAt: Keys.toExpiresAt(now),
          };
          await deps.store.approveMapTransactional(
            nextMeta,
            meta.authorityEpoch,
            meta.mapVersion,
            mapVersionItem,
            updatedSlots,
          );
          return jsonResponse(event, deps, 200, {
            ok: true,
            mapVersion: nextMapVersion,
            activeMap: mapVersionItem,
            snapshot: buildSnapshotPayload(nextMeta, refreshedSlots, now, { activeMap: mapVersionItem }),
          });
        }

        // GET /events/{eventId}/maps/active (organizer JWT, active guest, OR paired camera)
        if (method === 'GET' && sub === 'maps/active') {
          const org = getOrganizerIdentity(event);
          const isOrg = Boolean(org && isEventOwner(org, meta.ownerSub));
          if (!isOrg) {
            const bearer = extractBearerToken(event);
            if (!bearer) return jsonResponse(event, deps, 403, { error: 'SESSION_AUTH_REQUIRED' });
            const [slots, cam] = await Promise.all([
              deps.store.getSlots(eventId),
              findActiveCameraSession(deps.store, eventId, bearer, now),
            ]);
            if (!cam && !findActiveGuestSlot(slots, bearer)) {
              return jsonResponse(event, deps, 403, { error: 'SESSION_AUTH_REQUIRED' });
            }
          }
          const activeMap = meta.mapVersion > 1 ? await deps.store.getMapVersion(eventId, meta.mapVersion) : null;
          return jsonResponse(event, deps, 200, {
            eventId,
            mapVersion: meta.mapVersion,
            activeMap,
          });
        }

        // Organiser control routes: Cognito JWT organizer group + owner check strictly enforced
        if (method === 'POST' && sub.startsWith('control/')) {
          const org = getOrganizerIdentity(event);
          if (!org || !isEventOwner(org, meta.ownerSub)) {
            return jsonResponse(event, deps, 403, {
              error: 'ORGANIZER_OWNER_REQUIRED',
              message: 'Verified Cognito organizer owning this event is required. Join codes grant no control rights.',
            });
          }
          const action = sub.slice('control/'.length);
          const body = parseBody(event);
          const effective = computeEffectiveShowState(meta, now);
          const slots = await deps.store.getSlots(eventId);

          if (action === 'prepare') {
            if ((effective.showStatus === 'COMMITTED' || effective.showStatus === 'PLAYING') && !body['replaceActive']) {
              return jsonResponse(event, deps, 200, {
                ok: false,
                ignored: true,
                reason: 'DUPLICATE_PREPARE_ACTIVE_COMMIT',
                snapshot: buildSnapshotPayload(meta, slots, now),
              });
            }
            const nextEpoch = meta.authorityEpoch + 1;
            const nextShow = meta.showVersion + 1;
            const windowMs = Math.min(300_000, Math.max(10_000, Number(body['prepareWindowMs']) || DEFAULT_PREPARE_WINDOW_MS));
            const preparedExpiresAtMs = now + windowMs;
            const manifest = buildValidatedManifest(body['manifest'], meta, nextEpoch, nextShow, 'PREPARED', 0, preparedExpiresAtMs);
            const nextMeta: EventMetaItem = {
              ...meta,
              authorityEpoch: nextEpoch,
              showVersion: nextShow,
              showStatus: 'PREPARED',
              preparedEpoch: nextEpoch,
              preparedShowVersion: nextShow,
              preparedMapVersion: meta.mapVersion,
              preparedExpiresAtMs,
              manifest,
              startAtMs: null,
              durationMs: manifest.durationMs,
              leaseUntilMs: null,
              updatedAtMs: now,
              expiresAt: Keys.toExpiresAt(now),
            };
            await deps.store.putEventMetaIfEpochMatches(nextMeta, meta.authorityEpoch, meta.showStatus);
            return jsonResponse(event, deps, 200, {
              ok: true,
              epoch: nextEpoch,
              showVersion: nextShow,
              snapshot: buildSnapshotPayload(nextMeta, slots, now),
            });
          }

          if (action === 'commit') {
            const reqEpoch = Number(body['epoch'] ?? meta.authorityEpoch);
            const reqShow = Number(body['showVersion'] ?? meta.showVersion);
            const reqMap = Number(body['mapVersion'] ?? meta.mapVersion);
            if (effective.showStatus === 'STOPPED' && reqEpoch <= meta.authorityEpoch) {
              return jsonResponse(event, deps, 409, { error: 'COMMIT_REJECTED_AFTER_STOP', snapshot: buildSnapshotPayload(meta, slots, now) });
            }
            if (effective.showStatus !== 'PREPARED') {
              return jsonResponse(event, deps, 409, { error: 'NOT_PREPARED', showStatus: effective.showStatus, snapshot: buildSnapshotPayload(meta, slots, now) });
            }
            if (reqEpoch !== meta.preparedEpoch || reqShow !== meta.preparedShowVersion || reqMap !== meta.preparedMapVersion) {
              return jsonResponse(event, deps, 409, { error: 'PREPARE_MISMATCH', snapshot: buildSnapshotPayload(meta, slots, now) });
            }
            if (meta.preparedExpiresAtMs === null || now > meta.preparedExpiresAtMs) {
              return jsonResponse(event, deps, 409, { error: 'PREPARE_EXPIRED', snapshot: buildSnapshotPayload(meta, slots, now) });
            }
            const leadTimeMs = Math.min(15_000, Math.max(250, Number(body['leadTimeMs']) || 3_000));
            const leaseMs = Math.min(MAX_LEASE_MS, Math.max(5_000, Number(body['leaseMs']) || MAX_LEASE_MS));
            const startAtMs = now + leadTimeMs;
            const leaseUntilMs = Math.min(startAtMs + leaseMs, now + MAX_LEASE_MS);
            const nextMeta: EventMetaItem = {
              ...meta,
              showStatus: 'COMMITTED',
              startAtMs,
              leaseUntilMs,
              manifest: meta.manifest ? { ...meta.manifest, status: 'COMMITTED', startAtMs, leaseUntilMs } : null,
              updatedAtMs: now,
              expiresAt: Keys.toExpiresAt(now),
            };
            await deps.store.putEventMetaIfEpochMatches(nextMeta, meta.authorityEpoch, 'PREPARED');
            return jsonResponse(event, deps, 200, {
              ok: true,
              startAtMs,
              leaseUntilMs,
              snapshot: buildSnapshotPayload(nextMeta, slots, now),
            });
          }

          if (action === 'renew') {
            const reqEpoch = Number(body['epoch'] ?? meta.authorityEpoch);
            const reqShow = Number(body['showVersion'] ?? meta.showVersion);
            if (effective.showStatus === 'EXPIRED') {
              return jsonResponse(event, deps, 409, { error: 'LEASE_ALREADY_EXPIRED', showStatus: effective.showStatus, snapshot: buildSnapshotPayload(meta, slots, now) });
            }
            if (effective.showStatus !== 'COMMITTED' && effective.showStatus !== 'PLAYING') {
              return jsonResponse(event, deps, 409, { error: 'NOT_ACTIVE', showStatus: effective.showStatus, snapshot: buildSnapshotPayload(meta, slots, now) });
            }
            if (reqEpoch !== meta.authorityEpoch || reqShow !== meta.showVersion) {
              return jsonResponse(event, deps, 409, { error: 'RENEW_MISMATCH', snapshot: buildSnapshotPayload(meta, slots, now) });
            }
            if (meta.leaseUntilMs === null || now > meta.leaseUntilMs) {
              return jsonResponse(event, deps, 409, { error: 'LEASE_ALREADY_EXPIRED', snapshot: buildSnapshotPayload(meta, slots, now) });
            }
            const leaseMs = Math.min(MAX_LEASE_MS, Math.max(5_000, Number(body['leaseMs']) || MAX_LEASE_MS));
            const leaseUntilMs = now + leaseMs;
            const nextMeta: EventMetaItem = {
              ...meta,
              showStatus: effective.showStatus,
              leaseUntilMs,
              manifest: meta.manifest ? { ...meta.manifest, status: effective.showStatus, leaseUntilMs } : null,
              updatedAtMs: now,
              expiresAt: Keys.toExpiresAt(now),
            };
            await deps.store.putEventMetaIfEpochMatches(nextMeta, meta.authorityEpoch);
            return jsonResponse(event, deps, 200, { ok: true, leaseUntilMs, snapshot: buildSnapshotPayload(nextMeta, slots, now) });
          }

          if (action === 'stop') {
            const nextEpoch = meta.authorityEpoch + 1;
            const nextMeta: EventMetaItem = {
              ...meta,
              authorityEpoch: nextEpoch,
              showStatus: 'STOPPED',
              preparedExpiresAtMs: null,
              preparedEpoch: null,
              preparedShowVersion: null,
              preparedMapVersion: null,
              startAtMs: null,
              leaseUntilMs: null,
              manifest: meta.manifest ? { ...meta.manifest, status: 'STOPPED', authorityEpoch: nextEpoch, leaseUntilMs: 0 } : null,
              updatedAtMs: now,
              expiresAt: Keys.toExpiresAt(now),
            };
            await deps.store.putEventMetaIfEpochMatches(nextMeta, meta.authorityEpoch);
            return jsonResponse(event, deps, 200, { ok: true, epoch: nextEpoch, snapshot: buildSnapshotPayload(nextMeta, slots, now) });
          }
        }
      }

      // POST /me/events/{eventId}/join (Cognito JWT — signed-in account joins/resumes event)
      const meJoinMatch = /^\/me\/events\/([^/]+)\/join$/.exec(pathname);
      if (method === 'POST' && meJoinMatch) {
        const user = getAuthenticatedUser(event);
        if (!user) {
          return jsonResponse(event, deps, 403, { error: 'AUTH_REQUIRED', message: 'Sign in with Cognito first.' });
        }
        const eventId = decodeURIComponent(meJoinMatch[1]!);
        if (!isValidEventId(eventId)) {
          return jsonResponse(event, deps, 400, { error: 'INVALID_EVENT_ID' });
        }
        const meta = await deps.store.getEventMeta(eventId);
        if (!meta) {
          return jsonResponse(event, deps, 404, { error: 'EVENT_NOT_FOUND', message: `Unknown eventId "${eventId}".` });
        }
        const body = parseBody(event);
        const code = normalizeCode(body['code'] ?? body['joinCode']);
        if (code && code !== meta.joinCode) {
          return jsonResponse(event, deps, 403, { error: 'CODE_MISMATCH', message: 'Join code does not match this event.' });
        }
        if (meta.status !== 'OPEN') {
          return jsonResponse(event, deps, 403, { error: 'EVENT_CLOSED', message: `Event is ${meta.status}.` });
        }
        const profile = await deps.store.getUserProfile(user.sub);
        const displayName = (
          (typeof body['displayName'] === 'string' && body['displayName'].trim()) ||
          profile?.displayName ||
          user.name
        ).slice(0, 32);
        const res = await claimOrResumeEventSlot({
          store: deps.store,
          meta,
          now,
          existingPid: typeof body['participantId'] === 'string' ? body['participantId'] : null,
          existingToken: typeof body['guestToken'] === 'string' ? body['guestToken'] : null,
          userSub: user.sub,
          displayName,
        });
        return jsonResponse(event, deps, res.statusCode, res.payload);
      }

      return jsonResponse(event, deps, 404, { error: 'ROUTE_NOT_FOUND', path: pathname });
    } catch (err) {
      if (err instanceof ConditionalCheckFailedError) {
        return jsonResponse(event, deps, 409, { error: 'STATE_CONFLICT', message: 'Concurrent state change — please retry.' });
      }
      const msg = err instanceof Error ? err.message : 'INTERNAL_ERROR';
      const status = msg === 'PAYLOAD_TOO_LARGE' ? 413 : msg === 'INVALID_JSON' || err instanceof SyntaxError ? 400 : 500;
      return jsonResponse(event, deps, status, { error: status === 500 ? 'INTERNAL_ERROR' : msg });
    }
  };
}

let cachedHandler: ReturnType<typeof createHttpHandler> | null = null;

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  if (!cachedHandler) {
    const tableName = process.env['TABLE_NAME'] ?? '';
    if (!tableName) {
      // Preserve /health response even if invoked with minimal config
      if ((event.rawPath ?? '/health') === '/health') {
        return {
          statusCode: 200,
          headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
          body: JSON.stringify({ status: 'healthy' }),
        };
      }
      return {
        statusCode: 500,
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
        body: JSON.stringify({ error: 'TABLE_NAME_NOT_CONFIGURED' }),
      };
    }
    const allowedOrigins = (process.env['ALLOWED_CORS_ORIGINS'] ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const store = await createDynamoSyncStore(tableName);
    cachedHandler = createHttpHandler({
      store,
      nowFn: () => Date.now(),
      allowedOrigins,
    });
  }
  return cachedHandler(event);
};
