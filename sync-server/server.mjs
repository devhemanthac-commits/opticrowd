#!/usr/bin/env node
// OptiCrowd Local Reference HTTP Sync Server (zero runtime dependencies, Node 22/24).
// Mirrors the exact AWS API Gateway HTTP + Lambda + DynamoDB contract for the 4-slot
// winter show milestone (TL, TR, BL, BR).
//
// Security notes:
// - Binds 127.0.0.1 by default. Pass --host 0.0.0.0 ONLY on a trusted local Wi-Fi for phone tests.
// - Generates a random ephemeral organizer token per run (or reads OPTICROWD_ORGANIZER_TOKEN env).
// - Never embeds credentials in client source, responses, logs, or QR codes.
// - Join codes grant ZERO organizer privileges.

import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  MarkerPoolAllocator,
  validateCameraObservationBatch,
} from '../Core/src/spatial/optical.ts';
import { assignFourSlotsOptimal } from '../Core/src/spatial/homography.ts';

export const SLOT_DEFS = Object.freeze([
  Object.freeze({ slot: 'TL', u: 0.25, v: 0.25, zoneId: 'ZONE_A', label: 'Top Left' }),
  Object.freeze({ slot: 'TR', u: 0.75, v: 0.25, zoneId: 'ZONE_A', label: 'Top Right' }),
  Object.freeze({ slot: 'BL', u: 0.25, v: 0.75, zoneId: 'ZONE_A', label: 'Bottom Left' }),
  Object.freeze({ slot: 'BR', u: 0.75, v: 0.75, zoneId: 'ZONE_A', label: 'Bottom Right' }),
]);

export const MAX_LEASE_MS = 30_000;
export const DEFAULT_PREPARE_WINDOW_MS = 120_000;

export const DEFAULT_WINTER_SWEEP_MANIFEST = Object.freeze({
  title: 'Winter Four-Corner Sweep',
  durationMs: 60_000,
  timeline: [
    {
      id: 'winter_sweep',
      effect: 'WAVE',
      offsetMs: 0,
      durationMs: 60_000,
      transitionInMs: 800,
      palette: ['#0E2447', '#3B82F6', '#7DD3FC', '#FBBF49'],
      parameters: {
        speedHz: 0.22,
        directionDeg: 35,
        seed: 2027,
      },
    },
  ],
  safetyProfile: {
    maxBrightness: 0.9,
    maxTransitionHz: 1.5,
    reducedMotion: false,
  },
  reducedMotionFallback: {
    effect: 'SOLID',
    palette: ['#3B82F6'],
  },
});

function normalizeCode(raw) {
  return String(raw ?? '').trim().toUpperCase();
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
    'access-control-allow-headers': 'Authorization, Content-Type, Cache-Control',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      const err = new Error('PAYLOAD_TOO_LARGE');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('INVALID_JSON');
    err.statusCode = 400;
    throw err;
  }
}

function extractBearer(req) {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export function createSyncServer(options = {}) {
  const nowFn = options.nowFn ?? (() => Date.now());
  const organizerToken = options.organizerToken || process.env.OPTICROWD_ORGANIZER_TOKEN || crypto.randomBytes(24).toString('base64url');

  // eventId -> EventState
  const events = new Map();
  // joinCode (UPPER) -> eventId
  const codeIndex = new Map();

  function initializeEvent({ eventId, joinCode, name, venue, status }) {
    const now = nowFn();
    const state = {
      eventId,
      joinCode,
      name, venue, status,
      zoneId: 'ZONE_A',
      mapVersion: 1,
      registrationEpoch: 1,
      authorityEpoch: 0,
      showVersion: 0,
      showStatus: 'IDLE', // IDLE | PREPARED | COMMITTED | PLAYING | STOPPED | EXPIRED | COMPLETED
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
      // slot -> participant record | null
      slots: { TL: null, TR: null, BL: null, BR: null },
      // participantId -> slot
      participantSlots: new Map(),
      // participantId -> guestToken
      guestTokens: new Map(),
      // Central authoritative DICT_4X4_50 marker allocator (0..3 reserved for anchors, 4..49 attendees)
      markerPool: new MarkerPoolAllocator('DICT_4X4_50', [0, 1, 2, 3], 15 * 60 * 1000),
      // Camera sessions (sessionId -> { sessionId, zoneId, registrationEpoch, pairingCodeHash, pairingUsed, cameraToken, status, createdAtMs, expiresAtMs, lastScanAtMs, lastSeq })
      cameraSessions: new Map(),
      processedIdempotencyKeys: new Set(),
      draftMap: null,
      activeMap: {
        mapVersion: 1,
        zoneId: 'ZONE_A',
        frame: 'view-normalized',
        status: 'APPROVED',
        source: 'DEFAULT_SLOTS',
        approvedAtMs: now,
        participants: {},
      },
      previousApprovedMap: null,
      // audit log (redacted — never stores tokens)
      audit: [
        { atMs: now, type: 'EVENT_CREATED', summary: 'Event created' },
      ],
    };
    events.set(eventId, state);
    codeIndex.set(joinCode, eventId);
    return state;
  }

  if (options.seedDefault !== false) {
    initializeEvent({ eventId: 'evt_winter_hacks_2027', joinCode: '2027', name: 'Winter Hacks 2027', venue: 'Main Hall', status: 'OPEN' });
  }
  for (const saved of options.savedEvents ?? []) initializeEvent(saved);

  function saveMetadata() {
    options.onEventsChanged?.([...events.values()].map(({ eventId, joinCode, name, venue, status }) =>
      ({ eventId, joinCode, name, venue, status })));
  }

  function reconcileShowLifecycle(ev, now) {
    if (ev.showStatus === 'PREPARED' && ev.preparedExpiresAtMs !== null && now > ev.preparedExpiresAtMs) {
      ev.showStatus = 'EXPIRED';
      ev.manifest = null;
      ev.updatedAtMs = now;
      return;
    }
    if (ev.showStatus === 'COMMITTED' || ev.showStatus === 'PLAYING') {
      if (ev.startAtMs !== null && now >= ev.startAtMs + ev.durationMs) {
        ev.showStatus = 'COMPLETED';
        ev.leaseUntilMs = null;
        ev.updatedAtMs = now;
      } else if (ev.leaseUntilMs !== null && now > ev.leaseUntilMs) {
        ev.showStatus = 'EXPIRED';
        ev.updatedAtMs = now;
      } else if (ev.startAtMs !== null && now >= ev.startAtMs && ev.showStatus === 'COMMITTED') {
        ev.showStatus = 'PLAYING';
      }
    }
  }

  function buildSnapshot(ev, now) {
    reconcileShowLifecycle(ev, now);
    const activeSlots = SLOT_DEFS.map((def) => {
      const p = ev.slots[def.slot];
      const isReady = Boolean(
        p &&
        p.readyEpoch === ev.authorityEpoch &&
        p.readyShowVersion === ev.showVersion &&
        p.readyMapVersion === ev.mapVersion
      );
      return {
        slot: def.slot,
        label: def.label,
        u: p?.approvedPos ? p.approvedPos.u : def.u,
        v: p?.approvedPos ? p.approvedPos.v : def.v,
        joinU: def.u,
        joinV: def.v,
        zoneId: def.zoneId,
        occupied: Boolean(p),
        participantId: p ? p.participantId : null,
        markerId: p ? p.markerId : null,
        mappingSource: p?.approvedPos ? p.approvedPos.mappingSource : 'MANUAL_SLOT',
        connected: Boolean(p && now - p.lastSeenAtMs <= 15_000),
        ready: isReady,
        positionStale: Boolean(p?.positionStale),
        motionState: p?.motionState || 'STATIONARY',
        trackingState: p?.trackingState || 'normal',
        arCapability: p?.arCapability || 'OPTICAL_IMU_FALLBACK',
        positionUpdatedAtMs: p?.positionUpdatedAtMs ?? p?.approvedPos?.approvedAtMs ?? null,
        lastSeenAtMs: p ? p.lastSeenAtMs : null,
        syncUncertaintyMs: p ? p.syncUncertaintyMs : null,
      };
    });

    const connectedCount = activeSlots.filter((s) => s.occupied && s.connected).length;
    const occupiedCount = activeSlots.filter((s) => s.occupied).length;
    const readyCount = activeSlots.filter((s) => s.ready).length;

    return {
      mode: 'local-reference',
      serverNowMs: now,
      eventId: ev.eventId,
      joinCode: ev.joinCode,
      name: ev.name,
      venue: ev.venue,
      eventStatus: ev.status,
      zoneId: ev.zoneId,
      mapVersion: ev.mapVersion,
      registrationEpoch: ev.registrationEpoch,
      authorityEpoch: ev.authorityEpoch,
      showVersion: ev.showVersion,
      showStatus: ev.showStatus,
      preparedExpiresAtMs: ev.preparedExpiresAtMs,
      manifest: ev.manifest,
      startAtMs: ev.startAtMs,
      durationMs: ev.durationMs,
      leaseUntilMs: ev.leaseUntilMs,
      slots: activeSlots,
      occupiedCount,
      connectedCount,
      readyCount,
      activeMap: ev.activeMap,
      hasDraftMap: Boolean(ev.draftMap),
      cameraSessionsCount: [...ev.cameraSessions.values()].filter((s) => s.status === 'OPEN' && s.expiresAtMs > now).length,
      updatedAtMs: ev.updatedAtMs,
      audit: ev.audit.slice(0, 12),
    };
  }

  function authorizeOrganizer(req, res) {
    const token = extractBearer(req);
    if (!token || !constantTimeEqual(token, organizerToken)) {
      sendJson(res, 403, { error: 'ORGANIZER_AUTH_REQUIRED', message: 'Valid organizer token required. Join codes grant no control privileges.' });
      return false;
    }
    return true;
  }

  function authorizeGuestOrOrganizer(req, ev, participantId) {
    const token = extractBearer(req);
    if (!token) return null;
    if (constantTimeEqual(token, organizerToken)) {
      return { role: 'organizer', participantId: null };
    }
    if (participantId) {
      const expected = ev.guestTokens.get(participantId);
      if (expected && constantTimeEqual(token, expected)) {
        return { role: 'guest', participantId };
      }
      return null;
    }
    // Match guest token across event participants
    for (const [pid, expected] of ev.guestTokens.entries()) {
      if (constantTimeEqual(token, expected)) {
        return { role: 'guest', participantId: pid };
      }
    }
    return null;
  }

  function authorizeOrganizerOrCamera(req, ev, now) {
    const token = extractBearer(req);
    if (!token) return null;
    if (constantTimeEqual(token, organizerToken)) {
      return { role: 'organizer', sessionId: null };
    }
    for (const [sid, sess] of ev.cameraSessions.entries()) {
      if (
        sess.status === 'OPEN' &&
        sess.expiresAtMs > now &&
        sess.cameraToken &&
        constantTimeEqual(token, sess.cameraToken)
      ) {
        return { role: 'camera-session', sessionId: sid };
      }
    }
    return null;
  }

  function pushAudit(ev, now, type, summary) {
    ev.audit.unshift({ atMs: now, type, summary });
    if (ev.audit.length > 50) ev.audit.length = 50;
  }

  function validateManifestShape(raw, ev, epoch, showVersion, startAtMs, leaseUntilMs) {
    const src = raw && typeof raw === 'object' ? raw : DEFAULT_WINTER_SWEEP_MANIFEST;
    const durationMs = Math.max(5_000, Math.min(300_000, Number(src.durationMs) || 60_000));
    const timeline = Array.isArray(src.timeline) && src.timeline.length > 0
      ? src.timeline.map((step, i) => ({
          id: String(step.id || `step_${i + 1}`),
          effect: String(step.effect || 'WAVE'),
          offsetMs: Math.max(0, Number(step.offsetMs) || 0),
          durationMs: Math.max(1_000, Number(step.durationMs) || durationMs),
          transitionInMs: Math.max(0, Number(step.transitionInMs) || 0),
          palette: Array.isArray(step.palette) && step.palette.length > 0
            ? step.palette.map(String)
            : ['#0E2447', '#3B82F6', '#7DD3FC', '#FBBF49'],
          parameters: step.parameters && typeof step.parameters === 'object'
            ? {
                ...step.parameters,
                speedHz: Math.min(2.0, Math.max(0.05, Number(step.parameters.speedHz) || 0.22)),
              }
            : { speedHz: 0.22, directionDeg: 35, seed: 2027 },
        }))
      : DEFAULT_WINTER_SWEEP_MANIFEST.timeline;

    const maxBrightness = Math.min(1.0, Math.max(0.1, Number(src.safetyProfile?.maxBrightness ?? 0.9)));
    const maxTransitionHz = Math.min(2.5, Math.max(0.1, Number(src.safetyProfile?.maxTransitionHz ?? 1.5)));

    return {
      schemaVersion: '1.1',
      eventId: ev.eventId,
      showVersion,
      mapVersion: ev.mapVersion,
      title: String(src.title || 'Winter Four-Corner Sweep').slice(0, 80),
      status: ev.showStatus,
      authorityEpoch: epoch,
      startAtMs,
      durationMs,
      leaseUntilMs,
      assetHashes: {},
      timeline,
      safetyProfile: {
        maxBrightness,
        maxTransitionHz,
        reducedMotion: Boolean(src.safetyProfile?.reducedMotion),
      },
      reducedMotionFallback: src.reducedMotionFallback && typeof src.reducedMotionFallback === 'object'
        ? {
            effect: String(src.reducedMotionFallback.effect || 'SOLID'),
            palette: Array.isArray(src.reducedMotionFallback.palette) && src.reducedMotionFallback.palette.length > 0
              ? src.reducedMotionFallback.palette.map(String)
              : ['#3B82F6'],
          }
        : { effect: 'SOLID', palette: ['#3B82F6'] },
      requiresHumanApproval: false,
    };
  }

  const handleRequest = async (req, res) => {
    const method = req.method || 'GET';
    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
        'access-control-allow-headers': 'Authorization, Content-Type, Cache-Control',
      });
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = url.pathname;
    const now = nowFn();

    try {
      // GET /health
      if (method === 'GET' && pathname === '/health') {
        return sendJson(res, 200, {
          status: 'healthy',
          service: 'opticrowd-local-reference',
          mode: 'local-reference',
          serverNowMs: now,
        });
      }

      // GET /time (NTP-style t2/t3 timestamps)
      if (method === 'GET' && pathname === '/time') {
        const t2 = nowFn();
        const t3 = nowFn();
        return sendJson(res, 200, { serverRecvMs: t2, serverSendMs: t3 });
      }

      // POST /events/resolve (public strict code resolution — NEVER substitutes another event)
      if (method === 'POST' && pathname === '/events/resolve') {
        const body = await readJsonBody(req);
        const code = normalizeCode(body.joinCode ?? body.code);
        if (!code || !/^[A-Z0-9_-]{3,24}$/.test(code)) {
          return sendJson(res, 400, { error: 'INVALID_CODE', message: 'Enter a valid event code.' });
        }
        const eventId = codeIndex.get(code);
        const ev = eventId ? events.get(eventId) : null;
        if (!ev) {
          return sendJson(res, 404, { error: 'EVENT_NOT_FOUND', message: `No live event matches code "${code}".` });
        }
        if (ev.status !== 'OPEN') {
          return sendJson(res, 403, { error: 'EVENT_CLOSED', message: `Event "${ev.name}" is currently ${ev.status}.`, eventStatus: ev.status });
        }
        reconcileShowLifecycle(ev, now);
        return sendJson(res, 200, {
          eventId: ev.eventId,
          joinCode: ev.joinCode,
          name: ev.name,
          venue: ev.venue,
          status: ev.status,
          zoneId: ev.zoneId,
          mapVersion: ev.mapVersion,
          showVersion: ev.showVersion,
          authorityEpoch: ev.authorityEpoch,
          slotsAvailable: SLOT_DEFS.filter((d) => !ev.slots[d.slot]).length,
          totalSlots: SLOT_DEFS.length,
        });
      }

      // POST /events (organizer-only create/save event)
      if (method === 'POST' && pathname === '/events') {
        if (!authorizeOrganizer(req, res)) return;
        const body = await readJsonBody(req);
        const joinCode = normalizeCode(body.joinCode);
        if (!joinCode || !/^[A-Z0-9_-]{3,24}$/.test(joinCode)) {
          return sendJson(res, 400, { error: 'INVALID_CODE', message: 'Join code must be 3-24 alphanumeric characters.' });
        }
        const existingId = codeIndex.get(joinCode);
        if (existingId && existingId !== body.eventId) {
          return sendJson(res, 409, { error: 'CODE_IN_USE', message: `Join code "${joinCode}" is already in use.` });
        }
        const eventId = String(body.eventId || `evt_${crypto.randomBytes(6).toString('hex')}`);
        const status = body.status === 'CLOSED' || body.status === 'DRAFT' ? body.status : 'OPEN';
        if (!/^[A-Za-z0-9_-]{2,64}$/.test(eventId)) return sendJson(res, 400, { error: 'INVALID_EVENT_ID' });
        if (events.has(eventId)) return sendJson(res, 409, { error: 'EVENT_EXISTS', message: 'This event ID already exists. Load it or choose another ID.' });
        const state = initializeEvent({
          eventId, joinCode, status,
          name: String(body.name || 'OptiCrowd Event').slice(0, 80),
          venue: String(body.venue || 'Main Hall').slice(0, 80),
        });
        saveMetadata();
        return sendJson(res, 201, buildSnapshot(state, now));
      }

      // Event-scoped routes: /events/{eventId}/...
      const match = /^\/events\/([^/]+)(?:\/(.+))?$/.exec(pathname);
      if (match) {
        const eventId = decodeURIComponent(match[1]);
        const sub = match[2] || '';
        const ev = events.get(eventId);
        if (!ev) {
          return sendJson(res, 404, { error: 'EVENT_NOT_FOUND', message: `Unknown eventId "${eventId}".` });
        }

        if (method === 'GET' && sub === 'organizer/snapshot') {
          if (!authorizeOrganizer(req, res)) return;
          return sendJson(res, 200, { ...buildSnapshot(ev, now), draftMap: ev.draftMap });
        }

        // PATCH /events/{eventId} (organizer-only update saved metadata/code/status)
        if (method === 'PATCH' && sub === '') {
          if (!authorizeOrganizer(req, res)) return;
          const body = await readJsonBody(req);
          if (body.joinCode !== undefined) {
            const nextCode = normalizeCode(body.joinCode);
            if (!/^[A-Z0-9_-]{3,24}$/.test(nextCode)) {
              return sendJson(res, 400, { error: 'INVALID_CODE', message: 'Join code must be 3-24 alphanumeric characters.' });
            }
            const collision = codeIndex.get(nextCode);
            if (collision && collision !== ev.eventId) {
              return sendJson(res, 409, { error: 'CODE_IN_USE', message: `Join code "${nextCode}" is already used.` });
            }
            codeIndex.delete(ev.joinCode);
            ev.joinCode = nextCode;
            codeIndex.set(nextCode, ev.eventId);
          }
          if (body.name !== undefined) ev.name = String(body.name).slice(0, 80);
          if (body.venue !== undefined) ev.venue = String(body.venue).slice(0, 80);
          if (body.status === 'OPEN' || body.status === 'CLOSED' || body.status === 'DRAFT') {
            ev.status = body.status;
          }
          ev.updatedAtMs = now;
          saveMetadata();
          pushAudit(ev, now, 'EVENT_UPDATED', `Saved event (${ev.joinCode}, ${ev.status})`);
          return sendJson(res, 200, buildSnapshot(ev, now));
        }

        // POST /events/{eventId}/join (atomic 4-slot claim; idempotent repeat join preserves slot)
        if (method === 'POST' && sub === 'join') {
          const body = await readJsonBody(req);
          const providedCode = normalizeCode(body.joinCode ?? body.code);
          if (providedCode && providedCode !== ev.joinCode) {
            return sendJson(res, 403, { error: 'CODE_MISMATCH', message: 'Join code does not match this event.' });
          }
          if (ev.status !== 'OPEN') {
            return sendJson(res, 403, { error: 'EVENT_CLOSED', message: `Event is ${ev.status}.` });
          }

          // Safe repeat join: if client returns its valid event-scoped participantId + guestToken, preserve slot
          const existingPid = typeof body.participantId === 'string' ? body.participantId : null;
          const existingToken = typeof body.guestToken === 'string' ? body.guestToken : extractBearer(req);
          if (existingPid && existingToken) {
            const expectedToken = ev.guestTokens.get(existingPid);
            const assignedSlotName = ev.participantSlots.get(existingPid);
            if (expectedToken && constantTimeEqual(existingToken, expectedToken) && assignedSlotName) {
              const p = ev.slots[assignedSlotName];
              if (p && p.participantId === existingPid) {
                p.lastSeenAtMs = now;
                const def = SLOT_DEFS.find((d) => d.slot === assignedSlotName);
                return sendJson(res, 200, {
                  eventId: ev.eventId,
                  joinCode: ev.joinCode,
                  eventName: ev.name,
                  venue: ev.venue,
                  participantId: existingPid,
                  guestToken: expectedToken,
                  markerId: p.markerId,
                  registrationEpoch: ev.registrationEpoch,
                  slot: def.slot,
                  label: def.label,
                  u: p.approvedPos ? p.approvedPos.u : def.u,
                  v: p.approvedPos ? p.approvedPos.v : def.v,
                  zoneId: def.zoneId,
                  rejoined: true,
                  snapshot: buildSnapshot(ev, now),
                });
              }
            }
          }

          // Atomic first-free slot claim (TL -> TR -> BL -> BR)
          const freeDef = SLOT_DEFS.find((d) => ev.slots[d.slot] === null);
          if (!freeDef) {
            return sendJson(res, 409, {
              error: 'EVENT_FULL',
              message: 'All 4 positions (TL, TR, BL, BR) are currently occupied.',
              totalSlots: SLOT_DEFS.length,
            });
          }

          const participantId = `p_${crypto.randomBytes(8).toString('hex')}`;
          const guestToken = crypto.randomBytes(20).toString('base64url');
          const lease = ev.markerPool.allocate(ev.eventId, freeDef.zoneId, participantId, ev.registrationEpoch, now);
          const markerId = lease ? lease.markerId : null;
          ev.slots[freeDef.slot] = {
            participantId,
            markerId,
            registrationEpoch: ev.registrationEpoch,
            slot: freeDef.slot,
            u: freeDef.u,
            v: freeDef.v,
            approvedPos: null,
            positionStale: false,
            zoneId: freeDef.zoneId,
            joinedAtMs: now,
            lastSeenAtMs: now,
            readyEpoch: null,
            readyShowVersion: null,
            readyMapVersion: null,
            syncUncertaintyMs: null,
          };
          ev.participantSlots.set(participantId, freeDef.slot);
          ev.guestTokens.set(participantId, guestToken);
          ev.updatedAtMs = now;
          pushAudit(ev, now, 'PARTICIPANT_JOINED', `Slot ${freeDef.slot} claimed (marker #${markerId ?? 'none'})`);

          return sendJson(res, 201, {
            eventId: ev.eventId,
            joinCode: ev.joinCode,
            eventName: ev.name,
            venue: ev.venue,
            participantId,
            guestToken,
            markerId,
            registrationEpoch: ev.registrationEpoch,
            markerLeaseExpiresAtMs: lease ? lease.expiresAtMs : null,
            slot: freeDef.slot,
            label: freeDef.label,
            u: freeDef.u,
            v: freeDef.v,
            zoneId: freeDef.zoneId,
            rejoined: false,
            snapshot: buildSnapshot(ev, now),
          });
        }

        // POST /events/{eventId}/leave (guest deliberately exits — releases slot, cannot be undone by host)
        if (method === 'POST' && sub === 'leave') {
          const body = await readJsonBody(req);
          const auth = authorizeGuestOrOrganizer(req, ev, typeof body.participantId === 'string' ? body.participantId : null);
          if (!auth || (auth.role !== 'guest' && !body.participantId)) {
            return sendJson(res, 403, { error: 'GUEST_AUTH_REQUIRED' });
          }
          const pid = auth.role === 'guest' ? auth.participantId : String(body.participantId);
          const slotName = ev.participantSlots.get(pid);
          if (slotName && ev.slots[slotName]?.participantId === pid) {
            ev.markerPool.releaseAfterMapped(ev.eventId, pid);
            ev.slots[slotName] = null;
          }
          ev.participantSlots.delete(pid);
          ev.guestTokens.delete(pid);
          ev.updatedAtMs = now;
          pushAudit(ev, now, 'PARTICIPANT_LEFT', `Slot ${slotName ?? '?'} released`);
          return sendJson(res, 200, { ok: true, releasedSlot: slotName ?? null });
        }

        // GET /events/{eventId}/snapshot (foreground poll by authorized guest or organizer)
        if (method === 'GET' && sub === 'snapshot') {
          const auth = authorizeGuestOrOrganizer(req, ev, null);
          if (!auth) {
            return sendJson(res, 403, { error: 'SESSION_AUTH_REQUIRED', message: 'Valid guest or organizer session required.' });
          }
          if (auth.role === 'guest' && auth.participantId) {
            const slotName = ev.participantSlots.get(auth.participantId);
            const p = slotName ? ev.slots[slotName] : null;
            if (p && p.participantId === auth.participantId) {
              p.lastSeenAtMs = now;
            } else {
              return sendJson(res, 401, { error: 'SESSION_REVOKED', message: 'Your slot session is no longer active. Please rejoin.' });
            }
          }
          return sendJson(res, 200, buildSnapshot(ev, now));
        }

        // POST /events/{eventId}/ready (guest acknowledges exact prepared epoch/show/map)
        if (method === 'POST' && sub === 'ready') {
          const body = await readJsonBody(req);
          const auth = authorizeGuestOrOrganizer(req, ev, typeof body.participantId === 'string' ? body.participantId : null);
          if (!auth || auth.role !== 'guest' || !auth.participantId) {
            return sendJson(res, 403, { error: 'GUEST_AUTH_REQUIRED' });
          }
          const slotName = ev.participantSlots.get(auth.participantId);
          const p = slotName ? ev.slots[slotName] : null;
          if (!p) {
            return sendJson(res, 401, { error: 'SESSION_REVOKED' });
          }
          const e = Number(body.epoch);
          const s = Number(body.showVersion);
          const m = Number(body.mapVersion);
          if (e !== ev.authorityEpoch || s !== ev.showVersion || m !== ev.mapVersion) {
            return sendJson(res, 409, {
              error: 'VERSION_MISMATCH',
              expected: { epoch: ev.authorityEpoch, showVersion: ev.showVersion, mapVersion: ev.mapVersion },
            });
          }
          p.lastSeenAtMs = now;
          p.readyEpoch = e;
          p.readyShowVersion = s;
          p.readyMapVersion = m;
          p.syncUncertaintyMs = Number.isFinite(Number(body.uncertaintyMs)) ? Number(body.uncertaintyMs) : null;
          return sendJson(res, 200, { ok: true, slot: slotName, snapshot: buildSnapshot(ev, now) });
        }

        // POST /events/{eventId}/pose (guest updates live relative position, motionState, or stale flag)
        if (method === 'POST' && sub === 'pose') {
          const body = await readJsonBody(req);
          const auth = authorizeGuestOrOrganizer(req, ev, typeof body.participantId === 'string' ? body.participantId : null);
          if (!auth || auth.role !== 'guest' || !auth.participantId) {
            return sendJson(res, 403, { error: 'GUEST_AUTH_REQUIRED' });
          }
          const slotName = ev.participantSlots.get(auth.participantId);
          const p = slotName ? ev.slots[slotName] : null;
          if (!p) {
            return sendJson(res, 401, { error: 'SESSION_REVOKED' });
          }
          const incomingSeq = Number(body.seq);
          if (Number.isFinite(incomingSeq) && incomingSeq < (p.lastPoseSeq ?? 0)) {
            return sendJson(res, 200, { ok: true, staleSeqIgnored: true, snapshot: buildSnapshot(ev, now) });
          }

          p.lastSeenAtMs = now;
          p.lastPoseSeq = Number.isFinite(incomingSeq) ? incomingSeq : (p.lastPoseSeq ?? 0) + 1;
          if (typeof body.motionState === 'string' && body.motionState.trim()) {
            p.motionState = body.motionState.trim().slice(0, 32);
          }
          if (typeof body.trackingState === 'string' && body.trackingState.trim()) {
            p.trackingState = body.trackingState.trim().slice(0, 32);
          }
          if (typeof body.arCapability === 'string' && body.arCapability.trim()) {
            p.arCapability = body.arCapability.trim().slice(0, 48);
          }

          const hasCoords =
            body.u !== undefined &&
            body.v !== undefined &&
            Number.isFinite(Number(body.u)) &&
            Number.isFinite(Number(body.v));
          const hasDelta =
            body.deltaU !== undefined &&
            body.deltaV !== undefined &&
            Number.isFinite(Number(body.deltaU)) &&
            Number.isFinite(Number(body.deltaV));

          if (hasCoords || hasDelta) {
            const slotDef = SLOT_DEFS.find((d) => d.slot === slotName);
            const curU = Number(p.approvedPos?.u ?? p.u ?? slotDef?.u ?? 0.5);
            const curV = Number(p.approvedPos?.v ?? p.v ?? slotDef?.v ?? 0.5);
            const clamp01 = (val, minV = 0, maxV = 1) => Math.max(minV, Math.min(maxV, val));
            const rawU = hasCoords ? clamp01(Number(body.u)) : clamp01(curU + clamp01(Number(body.deltaU), -0.5, 0.5), 0.02, 0.98);
            const rawV = hasCoords ? clamp01(Number(body.v)) : clamp01(curV + clamp01(Number(body.deltaV), -0.5, 0.5), 0.02, 0.98);
            const ALLOWED_POSE_SOURCES = new Set([
              'STEP_IMU_TRACKED',
              'GEO_RELATIVE',
              'WEB_SENSOR_TRACKED',
              'ARCORE_VIO',
              'MANUAL_LIVE',
            ]);
            const requestedSource = typeof body.mappingSource === 'string' ? body.mappingSource.trim() : '';
            const mappingSource = ALLOWED_POSE_SOURCES.has(requestedSource) ? requestedSource : 'STEP_IMU_TRACKED';
            p.approvedPos = {
              u: Math.round(rawU * 1000) / 1000,
              v: Math.round(rawV * 1000) / 1000,
              mappingSource,
              mapVersion: ev.mapVersion,
              approvedAtMs: now,
            };
            p.positionStale = false;
            p.positionUpdatedAtMs = now;
            ev.updatedAtMs = now;
          } else if (typeof body.positionStale === 'boolean') {
            p.positionStale = body.positionStale;
          }

          return sendJson(res, 200, {
            ok: true,
            slot: slotName,
            u: p.approvedPos?.u ?? p.u,
            v: p.approvedPos?.v ?? p.v,
            mappingSource: p.approvedPos?.mappingSource ?? 'MANUAL_SLOT',
            positionStale: Boolean(p.positionStale),
            snapshot: buildSnapshot(ev, now),
          });
        }

        // ── CAMERA SESSION & OPTICAL MAPPING ENDPOINTS ──────────────────────────

        // POST /events/{eventId}/camera-sessions (ORGANIZER ONLY — returns single-use pairing code)
        if (method === 'POST' && sub === 'camera-sessions') {
          if (!authorizeOrganizer(req, res)) return;
          const body = await readJsonBody(req);
          if (body.replacePairing === true) {
            ev.cameraSessions.clear();
            ev.draftMap = null;
          }
          const sessionId = `cam_${crypto.randomBytes(6).toString('hex')}`;
          const pairingCode = crypto.randomBytes(9).toString('base64url');
          const pairingCodeHash = crypto.createHash('sha256').update(pairingCode).digest('hex');
          const expiresAtMs = now + 15 * 60 * 1000;
          const sess = {
            sessionId,
            zoneId: String(body.zoneId || ev.zoneId),
            registrationEpoch: ev.registrationEpoch,
            pairingCodeHash,
            pairingUsed: false,
            cameraToken: null,
            status: 'OPEN',
            createdAtMs: now,
            expiresAtMs,
            lastScanAtMs: null,
            lastSeq: 0,
          };
          ev.cameraSessions.set(sessionId, sess);
          pushAudit(ev, now, 'CAMERA_SESSION_OPENED', `Opened camera session ${sessionId}`);
          return sendJson(res, 201, {
            eventId: ev.eventId,
            sessionId,
            zoneId: sess.zoneId,
            registrationEpoch: sess.registrationEpoch,
            pairingCode,
            expiresAtMs,
            status: 'OPEN',
          });
        }

        // POST /events/{eventId}/camera-sessions/{sessionId}/pair (exchanges single-use pairingCode for scoped camera token)
        const pairMatch = /^camera-sessions\/([^/]+)\/pair$/.exec(sub);
        if (method === 'POST' && pairMatch) {
          const sid = decodeURIComponent(pairMatch[1]);
          const sess = ev.cameraSessions.get(sid);
          if (!sess || sess.status !== 'OPEN' || sess.expiresAtMs <= now) {
            return sendJson(res, 404, { error: 'CAMERA_SESSION_INVALID', message: 'Camera session missing or expired.' });
          }
          if (sess.pairingUsed) {
            return sendJson(res, 409, { error: 'PAIRING_CODE_USED', message: 'Single-use pairing code was already redeemed.' });
          }
          const body = await readJsonBody(req);
          const provided = String(body.pairingCode ?? '');
          const providedHash = crypto.createHash('sha256').update(provided).digest('hex');
          if (!provided || !constantTimeEqual(providedHash, sess.pairingCodeHash)) {
            return sendJson(res, 403, { error: 'INVALID_PAIRING_CODE' });
          }
          sess.pairingUsed = true;
          sess.cameraToken = `camtok_${crypto.randomBytes(20).toString('base64url')}`;
          return sendJson(res, 200, {
            eventId: ev.eventId,
            sessionId: sess.sessionId,
            zoneId: sess.zoneId,
            registrationEpoch: sess.registrationEpoch,
            cameraToken: sess.cameraToken,
            expiresAtMs: sess.expiresAtMs,
            eventName: ev.name,
            joinCode: ev.joinCode,
          });
        }

        // POST /events/{eventId}/camera-sessions/{sessionId}/close (organizer or paired camera)
        const closeMatch = /^camera-sessions\/([^/]+)\/close$/.exec(sub);
        if (method === 'POST' && closeMatch) {
          const auth = authorizeOrganizerOrCamera(req, ev, now);
          if (!auth) return sendJson(res, 403, { error: 'CAMERA_OR_ORGANIZER_AUTH_REQUIRED' });
          const sid = decodeURIComponent(closeMatch[1]);
          const sess = ev.cameraSessions.get(sid);
          if (!sess) return sendJson(res, 404, { error: 'CAMERA_SESSION_NOT_FOUND' });
          if (auth.role === 'camera-session' && auth.sessionId !== sid) {
            return sendJson(res, 403, { error: 'SESSION_MISMATCH' });
          }
          sess.status = 'CLOSED';
          sess.cameraToken = null;
          pushAudit(ev, now, 'CAMERA_SESSION_CLOSED', `Closed camera session ${sid}`);
          return sendJson(res, 200, { ok: true, sessionId: sid, status: 'CLOSED' });
        }

        // GET /events/{eventId}/markers (organizer or paired camera session)
        if (method === 'GET' && sub === 'markers') {
          const auth = authorizeOrganizerOrCamera(req, ev, now);
          if (!auth) return sendJson(res, 403, { error: 'CAMERA_OR_ORGANIZER_AUTH_REQUIRED' });
          const markers = [];
          for (const def of SLOT_DEFS) {
            const p = ev.slots[def.slot];
            if (!p) continue;
            markers.push({
              eventId: ev.eventId,
              zoneId: p.zoneId,
              registrationEpoch: ev.registrationEpoch,
              markerId: p.markerId,
              participantId: p.participantId,
              slot: p.slot,
              joinedAtMs: p.joinedAtMs,
              connected: now - p.lastSeenAtMs <= 15_000,
              approvedPos: p.approvedPos,
            });
          }
          return sendJson(res, 200, {
            eventId: ev.eventId,
            zoneId: ev.zoneId,
            registrationEpoch: ev.registrationEpoch,
            reservedAnchorIds: [0, 1, 2, 3],
            markers,
          });
        }

        // POST /events/{eventId}/maps/observations (organizer or paired camera session)
        if (method === 'POST' && sub === 'maps/observations') {
          const auth = authorizeOrganizerOrCamera(req, ev, now);
          if (!auth) return sendJson(res, 403, { error: 'CAMERA_OR_ORGANIZER_AUTH_REQUIRED' });
          const batch = await readJsonBody(req);
          const sid = String(batch.cameraSessionId ?? '');
          const sess = ev.cameraSessions.get(sid);
          if (!sess || sess.status !== 'OPEN' || sess.expiresAtMs <= now) {
            return sendJson(res, 403, { error: 'CAMERA_SESSION_INVALID', message: 'Camera session is closed or expired.' });
          }
          if (auth.role === 'camera-session' && auth.sessionId !== sid) {
            return sendJson(res, 403, { error: 'SESSION_MISMATCH' });
          }

          const activeLookup = ev.markerPool.getActiveLookupMap(ev.eventId, sess.zoneId, now);
          const seqMap = new Map([[sid, sess.lastSeq]]);
          const valRes = validateCameraObservationBatch(batch, {
            activeMarkerToParticipant: activeLookup,
            lastSeqByCameraSession: seqMap,
            processedIdempotencyKeys: ev.processedIdempotencyKeys,
            autoUnmirrorFrontCamera: batch.cameraMeta?.facing === 'front',
            minDwellFrames: 3,
          });

          if (valRes.skippedDuplicateBatch) {
            return sendJson(res, 200, {
              ok: true,
              skippedDuplicateBatch: true,
              warnings: valRes.warnings,
              draftMap: ev.draftMap,
            });
          }

          sess.lastSeq = Number(batch.seq);
          sess.lastScanAtMs = now;
          if (typeof batch.idempotencyKey === 'string') {
            ev.processedIdempotencyKeys.add(batch.idempotencyKey);
          }

          // Match detected participants against TL/TR/BL/BR optimally if all 4 detected
          const participantsMap = {};
          const acceptedForSlots = valRes.accepted.map((obs) => ({
            participantId: obs.participantId,
            markerId: obs.markerId,
            u: obs.u,
            v: obs.v,
          }));
          const slotMatch = acceptedForSlots.length === 4 ? assignFourSlotsOptimal(acceptedForSlots) : null;

          for (const obs of valRes.accepted) {
            const matchedSlot = slotMatch?.assignments.find((a) => a.participantId === obs.participantId)?.slot ?? null;
            participantsMap[obs.participantId] = {
              participantId: obs.participantId,
              markerId: obs.markerId,
              u: obs.u,
              v: obs.v,
              suggestedSlot: matchedSlot,
              apparentAreaRatio: obs.apparentAreaRatio,
              uncertainty: obs.uncertainty,
              trackingState: obs.trackingState,
              mappingSource: 'OPTICAL_PHONE_CAMERA',
              observedAtMs: obs.observedAtMs,
            };
          }

          const expectedParticipants = SLOT_DEFS.map((d) => ev.slots[d.slot]).filter(Boolean);
          const missingParticipantIds = expectedParticipants
            .filter((p) => !(p.participantId in participantsMap))
            .map((p) => p.participantId);

          ev.draftMap = {
            draftVersion: ev.mapVersion + 1,
            zoneId: sess.zoneId,
            cameraSessionId: sid,
            frame: 'view-normalized',
            capturedAtMs: Number(batch.capturedAtMs) || now,
            receivedAtMs: now,
            facing: batch.cameraMeta?.facing ?? 'rear',
            expectedCount: expectedParticipants.length,
            acceptedCount: valRes.accepted.length,
            rejectedCount: valRes.rejected.length,
            missingParticipantIds,
            unmatchedMarkerIds: valRes.unmatchedMarkerIds,
            duplicateMarkerIds: valRes.duplicateMarkerIds,
            cameraShiftedWarning: valRes.cameraShiftedWarning,
            mirrorWarning: valRes.mirrorWarning,
            slotMatchAmbiguous: slotMatch ? slotMatch.ambiguous : false,
            warnings: valRes.warnings,
            rejected: valRes.rejected,
            participants: participantsMap,
          };
          ev.updatedAtMs = now;
          pushAudit(ev, now, 'MAP_DRAFT_UPDATED', `Observed ${valRes.accepted.length}/${expectedParticipants.length} markers`);

          return sendJson(res, 200, {
            ok: true,
            validation: valRes,
            draftMap: ev.draftMap,
          });
        }

        // GET /events/{eventId}/maps/draft (organizer or paired camera session)
        if (method === 'GET' && sub === 'maps/draft') {
          const auth = authorizeOrganizerOrCamera(req, ev, now);
          if (!auth) return sendJson(res, 403, { error: 'CAMERA_OR_ORGANIZER_AUTH_REQUIRED' });
          return sendJson(res, 200, {
            eventId: ev.eventId,
            activeMapVersion: ev.mapVersion,
            activeMap: ev.activeMap,
            draftMap: ev.draftMap,
          });
        }

        // POST /events/{eventId}/maps/approve (ORGANIZER ONLY — never overwrites mid-show unless stopped/idle)
        if (method === 'POST' && sub === 'maps/approve') {
          if (!authorizeOrganizer(req, res)) return;
          reconcileShowLifecycle(ev, now);
          const body = await readJsonBody(req);
          if ((ev.showStatus === 'COMMITTED' || ev.showStatus === 'PLAYING') && !body.forceBoundary) {
            return sendJson(res, 409, {
              error: 'SHOW_ACTIVE_WAIT_BOUNDARY',
              message: 'Cannot replace active display map during an ongoing show. Stop first or approve at a show boundary.',
            });
          }

          // Allow manual corrections / dragged positions passed in body.participants
          const incoming = body.participants && typeof body.participants === 'object'
            ? body.participants
            : ev.draftMap?.participants;
          if (!incoming || Object.keys(incoming).length === 0) {
            return sendJson(res, 400, { error: 'NO_MAP_POSITIONS', message: 'No draft or manual positions supplied.' });
          }

          const approvedParticipants = {};
          for (const [pid, raw] of Object.entries(incoming)) {
            const u = Number(raw.u);
            const v = Number(raw.v);
            if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) {
              return sendJson(res, 400, { error: 'OUT_OF_BOUNDS_UV', participantId: pid });
            }
            approvedParticipants[pid] = {
              participantId: pid,
              markerId: raw.markerId ?? null,
              u,
              v,
              mappingSource: String(raw.mappingSource || 'OPTICAL_PHONE_CAMERA'),
              uncertainty: Number.isFinite(Number(raw.uncertainty)) ? Number(raw.uncertainty) : 0.01,
              approvedAtMs: now,
            };
            // Update participant's approved display position WITHOUT changing participantId or join slot
            const slotName = ev.participantSlots.get(pid);
            if (slotName && ev.slots[slotName]) {
              ev.slots[slotName].approvedPos = {
                u,
                v,
                mappingSource: approvedParticipants[pid].mappingSource,
                mapVersion: ev.mapVersion + 1,
                approvedAtMs: now,
              };
              ev.slots[slotName].positionStale = false;
              ev.slots[slotName].positionUpdatedAtMs = now;
            }
          }

          ev.previousApprovedMap = ev.activeMap;
          ev.mapVersion += 1;
          ev.activeMap = {
            mapVersion: ev.mapVersion,
            zoneId: ev.zoneId,
            frame: 'view-normalized',
            status: 'APPROVED',
            source: ev.draftMap ? 'OPTICAL_PHONE_CAMERA' : 'MANUAL_ADJUSTED',
            approvedAtMs: now,
            participants: approvedParticipants,
          };
          ev.draftMap = null;
          ev.updatedAtMs = now;
          pushAudit(ev, now, 'MAP_APPROVED', `Approved map v${ev.mapVersion} (${Object.keys(approvedParticipants).length} phones)`);

          return sendJson(res, 200, {
            ok: true,
            mapVersion: ev.mapVersion,
            activeMap: ev.activeMap,
            previousMapVersion: ev.previousApprovedMap?.mapVersion ?? null,
            snapshot: buildSnapshot(ev, now),
          });
        }

        // GET /events/{eventId}/maps/active (guest or organizer)
        if (method === 'GET' && sub === 'maps/active') {
          const auth = authorizeGuestOrOrganizer(req, ev, null);
          if (!auth) return sendJson(res, 403, { error: 'SESSION_AUTH_REQUIRED' });
          return sendJson(res, 200, {
            eventId: ev.eventId,
            mapVersion: ev.mapVersion,
            activeMap: ev.activeMap,
            previousApprovedMap: ev.previousApprovedMap,
          });
        }

        // POST /events/{eventId}/control/prepare (ORGANIZER ONLY)
        if (method === 'POST' && sub === 'control/prepare') {
          if (!authorizeOrganizer(req, res)) return;
          const body = await readJsonBody(req);
          reconcileShowLifecycle(ev, now);

          // Duplicate PREPARE must NOT cancel an active COMMIT/PLAYING show unless caller explicitly stops first
          if ((ev.showStatus === 'COMMITTED' || ev.showStatus === 'PLAYING') && !body.replaceActive) {
            return sendJson(res, 200, {
              ok: false,
              ignored: true,
              reason: 'DUPLICATE_PREPARE_ACTIVE_COMMIT',
              snapshot: buildSnapshot(ev, now),
            });
          }

          const nextEpoch = ev.authorityEpoch + 1;
          const nextShowVersion = ev.showVersion + 1;
          const prepareWindowMs = Math.min(300_000, Math.max(10_000, Number(body.prepareWindowMs) || DEFAULT_PREPARE_WINDOW_MS));
          ev.authorityEpoch = nextEpoch;
          ev.showVersion = nextShowVersion;
          ev.showStatus = 'PREPARED';
          ev.preparedEpoch = nextEpoch;
          ev.preparedShowVersion = nextShowVersion;
          ev.preparedMapVersion = ev.mapVersion;
          ev.preparedExpiresAtMs = now + prepareWindowMs;
          ev.startAtMs = null;
          ev.leaseUntilMs = null;
          const manifest = validateManifestShape(body.manifest, ev, nextEpoch, nextShowVersion, 0, ev.preparedExpiresAtMs);
          manifest.status = 'PREPARED';
          ev.manifest = manifest;
          ev.durationMs = manifest.durationMs;
          ev.updatedAtMs = now;
          pushAudit(ev, now, 'SHOW_PREPARED', `Prepared v${nextShowVersion} (epoch ${nextEpoch})`);
          return sendJson(res, 200, { ok: true, epoch: nextEpoch, showVersion: nextShowVersion, snapshot: buildSnapshot(ev, now) });
        }

        // POST /events/{eventId}/control/commit (ORGANIZER ONLY)
        if (method === 'POST' && sub === 'control/commit') {
          if (!authorizeOrganizer(req, res)) return;
          const body = await readJsonBody(req);
          reconcileShowLifecycle(ev, now);

          const reqEpoch = Number(body.epoch ?? ev.authorityEpoch);
          const reqShow = Number(body.showVersion ?? ev.showVersion);
          const reqMap = Number(body.mapVersion ?? ev.mapVersion);

          if (ev.showStatus === 'STOPPED' && reqEpoch <= ev.authorityEpoch) {
            return sendJson(res, 409, { error: 'COMMIT_REJECTED_AFTER_STOP', snapshot: buildSnapshot(ev, now) });
          }
          if (ev.showStatus !== 'PREPARED') {
            return sendJson(res, 409, { error: 'NOT_PREPARED', showStatus: ev.showStatus, snapshot: buildSnapshot(ev, now) });
          }
          if (reqEpoch !== ev.preparedEpoch || reqShow !== ev.preparedShowVersion || reqMap !== ev.preparedMapVersion) {
            return sendJson(res, 409, { error: 'PREPARE_MISMATCH', snapshot: buildSnapshot(ev, now) });
          }
          if (ev.preparedExpiresAtMs === null || now > ev.preparedExpiresAtMs) {
            ev.showStatus = 'EXPIRED';
            return sendJson(res, 409, { error: 'PREPARE_EXPIRED', snapshot: buildSnapshot(ev, now) });
          }

          const leadTimeMs = Math.min(15_000, Math.max(1_000, Number(body.leadTimeMs) || 3_000));
          const leaseMs = Math.min(MAX_LEASE_MS, Math.max(5_000, Number(body.leaseMs) || MAX_LEASE_MS));
          ev.startAtMs = now + leadTimeMs;
          ev.leaseUntilMs = Math.min(ev.startAtMs + leaseMs, now + MAX_LEASE_MS);
          ev.showStatus = 'COMMITTED';
          ev.manifest = {
            ...ev.manifest,
            status: 'COMMITTED',
            startAtMs: ev.startAtMs,
            leaseUntilMs: ev.leaseUntilMs,
          };
          ev.updatedAtMs = now;
          pushAudit(ev, now, 'SHOW_COMMITTED', `Committed v${ev.showVersion} (+${leadTimeMs}ms lead, epoch ${ev.authorityEpoch})`);
          return sendJson(res, 200, { ok: true, startAtMs: ev.startAtMs, leaseUntilMs: ev.leaseUntilMs, snapshot: buildSnapshot(ev, now) });
        }

        // POST /events/{eventId}/control/renew (ORGANIZER ONLY — cannot revive expired lease!)
        if (method === 'POST' && sub === 'control/renew') {
          if (!authorizeOrganizer(req, res)) return;
          const body = await readJsonBody(req);
          reconcileShowLifecycle(ev, now);

          const reqEpoch = Number(body.epoch ?? ev.authorityEpoch);
          const reqShow = Number(body.showVersion ?? ev.showVersion);
          if (ev.showStatus !== 'COMMITTED' && ev.showStatus !== 'PLAYING') {
            return sendJson(res, 409, { error: 'NOT_ACTIVE', showStatus: ev.showStatus, snapshot: buildSnapshot(ev, now) });
          }
          if (reqEpoch !== ev.authorityEpoch || reqShow !== ev.showVersion) {
            return sendJson(res, 409, { error: 'RENEW_MISMATCH', snapshot: buildSnapshot(ev, now) });
          }
          if (ev.leaseUntilMs === null || now > ev.leaseUntilMs) {
            ev.showStatus = 'EXPIRED';
            return sendJson(res, 409, { error: 'LEASE_ALREADY_EXPIRED', snapshot: buildSnapshot(ev, now) });
          }

          const leaseMs = Math.min(MAX_LEASE_MS, Math.max(5_000, Number(body.leaseMs) || MAX_LEASE_MS));
          ev.leaseUntilMs = now + leaseMs;
          if (ev.manifest) {
            ev.manifest = { ...ev.manifest, status: ev.showStatus, leaseUntilMs: ev.leaseUntilMs };
          }
          ev.updatedAtMs = now;
          return sendJson(res, 200, { ok: true, leaseUntilMs: ev.leaseUntilMs, snapshot: buildSnapshot(ev, now) });
        }

        // POST /events/{eventId}/control/stop (ORGANIZER ONLY — bumps epoch, invalidates earlier commands)
        if (method === 'POST' && sub === 'control/stop') {
          if (!authorizeOrganizer(req, res)) return;
          ev.authorityEpoch += 1;
          ev.showStatus = 'STOPPED';
          ev.preparedExpiresAtMs = null;
          ev.preparedEpoch = null;
          ev.preparedShowVersion = null;
          ev.preparedMapVersion = null;
          ev.startAtMs = null;
          ev.leaseUntilMs = null;
          if (ev.manifest) {
            ev.manifest = { ...ev.manifest, status: 'STOPPED', authorityEpoch: ev.authorityEpoch, leaseUntilMs: 0 };
          }
          ev.updatedAtMs = now;
          pushAudit(ev, now, 'SHOW_STOPPED', `Emergency STOP broadcast (epoch ${ev.authorityEpoch})`);
          return sendJson(res, 200, { ok: true, epoch: ev.authorityEpoch, snapshot: buildSnapshot(ev, now) });
        }

        return sendJson(res, 404, { error: 'ROUTE_NOT_FOUND', path: pathname });
      }

      return sendJson(res, 404, { error: 'ROUTE_NOT_FOUND', path: pathname });
    } catch (err) {
      const status = err?.statusCode || 500;
      return sendJson(res, status, { error: err?.message || 'INTERNAL_ERROR' });
    }
  };

  return { server: http.createServer(handleRequest), handleRequest, organizerToken, events };
}

// Run standalone when invoked directly
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const portIdx = args.indexOf('--port');
  const hostIdx = args.indexOf('--host');
  const port = portIdx >= 0 ? Number(args[portIdx + 1]) || 8787 : Number(process.env.PORT) || 8787;
  const host = hostIdx >= 0 ? String(args[hostIdx + 1]) : '127.0.0.1';

  const { server, organizerToken } = createSyncServer();
  server.listen(port, host, () => {
    console.log('=======================================================');
    console.log('OptiCrowd Local Reference Sync Server (NOT live AWS)');
    console.log(`URL:             http://${host}:${port}`);
    console.log('Default event:   evt_winter_hacks_2027 (code: 2027)');
    console.log('Slots:           TL, TR, BL, BR (4 atomic positions)');
    console.log(`Organizer token: ${organizerToken}`);
    console.log('Keep this token private — never embed in client code or QR.');
    console.log('=======================================================');
  });
}
