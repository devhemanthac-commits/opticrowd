// NTP-style monotonic clock sync, conditional state machines, compact WebSocket
// control wire codec, authority epoch guard, bounded lease expiry, and
// mass-crowd resilience helpers (jitter backoff, 2h WS rotation, zone batching).

import type {
  ClockSyncEstimate,
  CompactControlMessage,
  ControlDecision,
  EventStatus,
  NtpSample,
  OrderStatus,
  ParticipantStatus,
  ShowStatus,
} from '../contracts/types.ts';
import { clamp, median } from '../spatial/math.ts';

export const PROTOCOL_LIMITS = {
  minSyncSamples: 3,
  maxAcceptableRttMs: 120,
  maxAllowedUncertaintyMs: 60,
  maxLeaseDurationMs: 30_000, // bounded renewable playback lease
  wsProactiveReconnectMs: 105 * 60 * 1000, // proactively rotate before AWS API GW 2-hour hard close
  wsIdleHeartbeatMs: 4 * 60 * 1000, // keepalive before AWS API GW 10-min idle timeout
  defaultLeadTimeSmallMs: 2_000, // tight 2s lead for small/medium pre-warmed demos
  defaultLeadTimeMassMs: 5_000, // absorb staggered fan-out for mass crowds
  defaultFanOutBatchSize: 50,
} as const;

// ---------------------------------------------------------------------------
// 1. Exact NTP-Style Clock Sync (Monotonic Clock Anchored)
// ---------------------------------------------------------------------------

/** Builds a verified NTP sample from raw monotonic client & server UTC timestamps. */
export function buildNtpSample(
  t1MonotonicMs: number,
  t2ServerRecvMs: number,
  t3ServerSendMs: number,
  t4MonotonicMs: number,
): NtpSample {
  const rttMs = (t4MonotonicMs - t1MonotonicMs) - (t3ServerSendMs - t2ServerRecvMs);
  const clockOffsetMs = ((t2ServerRecvMs - t1MonotonicMs) + (t3ServerSendMs - t4MonotonicMs)) / 2;
  return {
    t1MonotonicMs,
    t2ServerRecvMs,
    t3ServerSendMs,
    t4MonotonicMs,
    rttMs,
    clockOffsetMs,
    uncertaintyMs: Math.max(0, rttMs / 2),
  };
}

/**
 * Filters high-RTT / asymmetric Wi-Fi spike outliers and picks the lowest-delay
 * observation subset. Returns valid=false if sync uncertainty is unsafe.
 */
export function computeClockSyncEstimate(
  samples: readonly NtpSample[],
  maxAcceptableRttMs: number = PROTOCOL_LIMITS.maxAcceptableRttMs,
  minSamples: number = PROTOCOL_LIMITS.minSyncSamples,
): ClockSyncEstimate {
  if (samples.length === 0) {
    return {
      valid: false,
      clockOffsetMs: 0,
      bestRttMs: Infinity,
      uncertaintyMs: Infinity,
      acceptedSamples: 0,
      rejectedSamples: 0,
      syncedAtMonotonicMs: 0,
      reason: 'NO_SAMPLES',
    };
  }

  // Reject impossible negative RTT or excessive spikes
  const bounded = samples.filter(
    (s) =>
      Number.isFinite(s.rttMs) &&
      Number.isFinite(s.clockOffsetMs) &&
      s.rttMs >= 0 &&
      s.rttMs <= maxAcceptableRttMs,
  );

  if (bounded.length < minSamples) {
    return {
      valid: false,
      clockOffsetMs: 0,
      bestRttMs: bounded.length > 0 ? Math.min(...bounded.map((s) => s.rttMs)) : Infinity,
      uncertaintyMs: Infinity,
      acceptedSamples: bounded.length,
      rejectedSamples: samples.length - bounded.length,
      syncedAtMonotonicMs: Math.max(...samples.map((s) => s.t4MonotonicMs)),
      reason: `INSUFFICIENT_LOW_RTT_SAMPLES:${bounded.length}<${minSamples}`,
    };
  }

  // Sort by lowest RTT first; drop spikes > 1.75x median RTT
  const sorted = [...bounded].sort((a, b) => a.rttMs - b.rttMs);
  const medRtt = median(sorted.map((s) => s.rttMs));
  const clean = sorted.filter((s) => s.rttMs <= Math.max(medRtt * 1.75, medRtt + 15));
  const best = clean[0]!;
  const uncertaintyMs = best.rttMs / 2;

  return {
    valid: uncertaintyMs <= PROTOCOL_LIMITS.maxAllowedUncertaintyMs,
    clockOffsetMs: best.clockOffsetMs,
    bestRttMs: best.rttMs,
    uncertaintyMs,
    acceptedSamples: clean.length,
    rejectedSamples: samples.length - clean.length,
    syncedAtMonotonicMs: best.t4MonotonicMs,
    ...(uncertaintyMs > PROTOCOL_LIMITS.maxAllowedUncertaintyMs ? { reason: 'UNCERTAINTY_TOO_HIGH' } : {}),
  };
}

/** Converts local monotonic clock reading to estimated authoritative server UTC ms. */
export function estimateServerTimeMs(sync: ClockSyncEstimate, currentMonotonicMs: number): number {
  return currentMonotonicMs + sync.clockOffsetMs;
}

// ---------------------------------------------------------------------------
// 2. Conditional Fail-Closed State Machines
// ---------------------------------------------------------------------------

const EVENT_TRANSITIONS: Readonly<Record<EventStatus, readonly EventStatus[]>> = {
  DRAFT: ['OPEN', 'CLOSED'],
  OPEN: ['CLOSED'],
  CLOSED: [],
};

const PARTICIPANT_TRANSITIONS: Readonly<Record<ParticipantStatus, readonly ParticipantStatus[]>> = {
  JOINED: ['MAPPING', 'RESYNC_REQUIRED', 'LEFT'],
  MAPPING: ['READY', 'RESYNC_REQUIRED', 'LEFT'],
  READY: ['PLAYING', 'MAPPING', 'RESYNC_REQUIRED', 'LEFT'],
  PLAYING: ['READY', 'RESYNC_REQUIRED', 'LEFT'],
  RESYNC_REQUIRED: ['MAPPING', 'READY', 'LEFT'],
  LEFT: ['JOINED'],
};

const SHOW_TRANSITIONS: Readonly<Record<ShowStatus, readonly ShowStatus[]>> = {
  DRAFT: ['VALIDATED', 'STOPPED'],
  VALIDATED: ['APPROVED', 'DRAFT', 'STOPPED'],
  APPROVED: ['PREPARED', 'DRAFT', 'STOPPED'],
  PREPARED: ['COMMITTED', 'SCHEDULED', 'STOPPED', 'EXPIRED'],
  COMMITTED: ['PLAYING', 'STOPPED', 'EXPIRED'],
  SCHEDULED: ['PLAYING', 'STOPPED', 'EXPIRED'],
  PLAYING: ['STOPPED', 'COMPLETED', 'EXPIRED'],
  STOPPED: ['DRAFT'],
  COMPLETED: ['DRAFT'],
  EXPIRED: ['DRAFT'],
};

const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  RESERVED: ['ACCEPTED', 'PREPARING', 'CANCELED', 'EXPIRED'],
  ACCEPTED: ['PREPARING', 'READY', 'CANCELED', 'EXPIRED'],
  PREPARING: ['READY', 'CANCELED'],
  READY: ['COLLECTED', 'EXPIRED'],
  COLLECTED: [],
  CANCELED: [],
  EXPIRED: [],
};

export function canTransitionEvent(from: EventStatus, to: EventStatus): boolean {
  return EVENT_TRANSITIONS[from].includes(to);
}

export function canTransitionParticipant(from: ParticipantStatus, to: ParticipantStatus): boolean {
  return PARTICIPANT_TRANSITIONS[from].includes(to);
}

export function canTransitionShow(from: ShowStatus, to: ShowStatus): boolean {
  return SHOW_TRANSITIONS[from].includes(to);
}

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

// ---------------------------------------------------------------------------
// 3. Compact WebSocket Control Codec (~35–120 bytes per message)
// ---------------------------------------------------------------------------

export function encodeCompactCommand(msg: CompactControlMessage): string {
  return JSON.stringify(msg);
}

export function decodeCompactCommand(raw: string): CompactControlMessage | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    if (obj['v'] !== 1 || typeof obj['e'] !== 'number' || !Number.isInteger(obj['e'])) return null;

    switch (obj['t']) {
      case 'PREPARE':
        if (
          typeof obj['s'] === 'number' &&
          typeof obj['m'] === 'number' &&
          typeof obj['u'] === 'string' &&
          typeof obj['h'] === 'string' &&
          typeof obj['l'] === 'number'
        ) {
          return obj as unknown as CompactControlMessage;
        }
        return null;
      case 'READY_ACK':
        if (
          typeof obj['s'] === 'number' &&
          typeof obj['m'] === 'number' &&
          typeof obj['p'] === 'string' &&
          typeof obj['um'] === 'number' &&
          (obj['ok'] === 0 || obj['ok'] === 1)
        ) {
          return obj as unknown as CompactControlMessage;
        }
        return null;
      case 'COMMIT':
        if (typeof obj['s'] === 'number' && typeof obj['ts'] === 'number' && typeof obj['l'] === 'number') {
          return obj as unknown as CompactControlMessage;
        }
        return null;
      case 'STOP':
        if (obj['x'] === 1) {
          return obj as unknown as CompactControlMessage;
        }
        return null;
      case 'RENEW':
        if (typeof obj['s'] === 'number' && typeof obj['l'] === 'number') {
          return obj as unknown as CompactControlMessage;
        }
        return null;
      default:
        return null;
    }
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 4. Playback Authority Guard (Monotonic Epoch, STOP Priority, Bounded Lease)
// ---------------------------------------------------------------------------

export interface ActivePlaybackState {
  readonly authorityEpoch: number;
  readonly preparedShowVersion: number | null;
  readonly preparedMapVersion: number | null;
  readonly committedShowVersion: number | null;
  readonly startAtMs: number | null;
  readonly leaseUntilMs: number | null;
  readonly stopped: boolean;
  readonly localExited: boolean;
}

export class PlaybackAuthorityGuard {
  private state: ActivePlaybackState = {
    authorityEpoch: 0,
    preparedShowVersion: null,
    preparedMapVersion: null,
    committedShowVersion: null,
    startAtMs: null,
    leaseUntilMs: null,
    stopped: true,
    localExited: false,
  };

  getState(): ActivePlaybackState {
    return this.state;
  }

  /** Local Exit ALWAYS overrides network commands immediately. */
  triggerLocalExit(): void {
    this.state = {
      ...this.state,
      stopped: true,
      localExited: true,
      committedShowVersion: null,
      startAtMs: null,
      leaseUntilMs: null,
    };
  }

  clearLocalExitForRejoin(): void {
    this.state = { ...this.state, localExited: false };
  }

  applyCommand(msg: CompactControlMessage, estimatedServerNowMs: number): ControlDecision {
    if (this.state.localExited) {
      return { accepted: false, action: 'IGNORED', reason: 'LOCAL_EXIT_ACTIVE' };
    }

    // STOP with epoch >= current ALWAYS wins immediately
    if (msg.t === 'STOP') {
      if (msg.e < this.state.authorityEpoch) {
        return { accepted: false, action: 'IGNORED', reason: 'STALE_STOP_EPOCH' };
      }
      this.state = {
        authorityEpoch: msg.e,
        preparedShowVersion: null,
        preparedMapVersion: null,
        committedShowVersion: null,
        startAtMs: null,
        leaseUntilMs: null,
        stopped: true,
        localExited: false,
      };
      return { accepted: true, action: 'STOPPED', reason: 'AUTHORITATIVE_STOP' };
    }

    // Reject any non-STOP command from a stale/superseded epoch (kills delayed COMMIT after STOP!)
    if (msg.e < this.state.authorityEpoch) {
      return { accepted: false, action: 'IGNORED', reason: 'STALE_AUTHORITY_EPOCH' };
    }

    // Cap lease duration defensively
    if (msg.t === 'PREPARE') {
      if (msg.l <= estimatedServerNowMs) {
        return { accepted: false, action: 'EXPIRED', reason: 'PREPARE_LEASE_ALREADY_EXPIRED' };
      }
      // Same stopped epoch cannot be re-prepared (must advance epoch after STOP)
      if (msg.e === this.state.authorityEpoch && this.state.stopped && this.state.authorityEpoch > 0) {
        return { accepted: false, action: 'IGNORED', reason: 'PREPARE_REJECTED_AFTER_STOP_SAME_EPOCH' };
      }
      // Duplicate PREPARE must NOT cancel an already committed active show
      if (
        msg.e === this.state.authorityEpoch &&
        !this.state.stopped &&
        this.state.committedShowVersion !== null
      ) {
        return { accepted: false, action: 'IGNORED', reason: 'DUPLICATE_PREPARE_ACTIVE_COMMIT' };
      }
      // Duplicate PREPARE for identical already-staged tuple is harmless (do not reset or regress)
      if (
        msg.e === this.state.authorityEpoch &&
        !this.state.stopped &&
        this.state.preparedShowVersion === msg.s &&
        this.state.preparedMapVersion === msg.m
      ) {
        return { accepted: false, action: 'IGNORED', reason: 'DUPLICATE_PREPARE_IGNORED' };
      }
      const boundedLease = Math.min(msg.l, estimatedServerNowMs + PROTOCOL_LIMITS.maxLeaseDurationMs);
      this.state = {
        authorityEpoch: msg.e,
        preparedShowVersion: msg.s,
        preparedMapVersion: msg.m,
        committedShowVersion: null,
        startAtMs: null,
        leaseUntilMs: boundedLease,
        stopped: false,
        localExited: false,
      };
      return { accepted: true, action: 'PREPARED', reason: 'MANIFEST_STAGED' };
    }

    if (msg.t === 'COMMIT') {
      if (this.state.stopped && msg.e === this.state.authorityEpoch) {
        return { accepted: false, action: 'IGNORED', reason: 'COMMIT_REJECTED_AFTER_STOP_SAME_EPOCH' };
      }
      // Require exact matching prepared epoch (prevents un-prepared higher-epoch COMMIT)
      if (msg.e !== this.state.authorityEpoch) {
        return { accepted: false, action: 'IGNORED', reason: 'COMMIT_EPOCH_NOT_PREPARED' };
      }
      if (this.state.preparedShowVersion !== msg.s || this.state.preparedMapVersion === null) {
        return { accepted: false, action: 'IGNORED', reason: 'SHOW_VERSION_NOT_PREPARED' };
      }
      // Prepare window must still be unexpired
      if (this.state.leaseUntilMs === null || estimatedServerNowMs > this.state.leaseUntilMs) {
        return { accepted: false, action: 'EXPIRED', reason: 'PREPARE_WINDOW_EXPIRED' };
      }
      if (msg.l <= estimatedServerNowMs) {
        return { accepted: false, action: 'EXPIRED', reason: 'COMMIT_LEASE_ALREADY_EXPIRED' };
      }
      // Harmless duplicate COMMIT for identical active show
      if (
        !this.state.stopped &&
        this.state.committedShowVersion === msg.s &&
        this.state.startAtMs === msg.ts
      ) {
        return { accepted: false, action: 'IGNORED', reason: 'DUPLICATE_COMMIT_IGNORED' };
      }
      const boundedLease = Math.min(msg.l, estimatedServerNowMs + PROTOCOL_LIMITS.maxLeaseDurationMs);
      this.state = {
        ...this.state,
        authorityEpoch: msg.e,
        committedShowVersion: msg.s,
        startAtMs: msg.ts,
        leaseUntilMs: boundedLease,
        stopped: false,
      };
      const lateMs = Math.max(0, estimatedServerNowMs - msg.ts);
      return {
        accepted: true,
        action: 'COMMITTED',
        reason: lateMs > 0 ? `LATE_JOIN_FAST_FORWARD:${Math.round(lateMs)}ms` : 'SCHEDULED_START',
      };
    }

    if (msg.t === 'RENEW') {
      if (this.state.stopped || this.state.committedShowVersion !== msg.s || msg.e !== this.state.authorityEpoch) {
        return { accepted: false, action: 'IGNORED', reason: 'RENEW_MISMATCH' };
      }
      // Prevent delayed RENEW from reviving an already-expired lease
      if (this.state.leaseUntilMs === null || estimatedServerNowMs > this.state.leaseUntilMs) {
        return { accepted: false, action: 'EXPIRED', reason: 'LEASE_ALREADY_EXPIRED' };
      }
      if (msg.l <= estimatedServerNowMs) {
        return { accepted: false, action: 'EXPIRED', reason: 'RENEW_EXPIRED' };
      }
      const boundedLease = Math.min(msg.l, estimatedServerNowMs + PROTOCOL_LIMITS.maxLeaseDurationMs);
      this.state = { ...this.state, leaseUntilMs: boundedLease };
      return { accepted: true, action: 'RENEWED', reason: 'LEASE_EXTENDED' };
    }

    return { accepted: false, action: 'IGNORED', reason: 'UNSUPPORTED_COMMAND' };
  }

  /** Returns true only while actively committed, not stopped/exited, and inside bounded lease. */
  isLeaseActive(estimatedServerNowMs: number): boolean {
    if (this.state.stopped || this.state.localExited) return false;
    if (this.state.committedShowVersion === null || this.state.leaseUntilMs === null) return false;
    return estimatedServerNowMs <= this.state.leaseUntilMs;
  }
}

// ---------------------------------------------------------------------------
// 5. Resilience Helpers (Thundering Herd, 2h WS Rotation, Zone Batching)
// ---------------------------------------------------------------------------

/** Full-jitter exponential backoff: random(0, min(maxCapMs, baseMs * 2^attempt)). */
export function computeFullJitterBackoffMs(
  attempt: number,
  baseMs = 250,
  maxCapMs = 15_000,
  rng: () => number = Math.random,
): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const ceiling = Math.min(maxCapMs, baseMs * Math.pow(2, safeAttempt));
  return Math.floor(clamp(rng(), 0, 1) * ceiling);
}

/** True when connection should proactively rotate before AWS API Gateway's 2-hour hard disconnect. */
export function shouldProactivelyRotateWebSocket(connectedAtMs: number, nowMs: number): boolean {
  return nowMs - connectedAtMs >= PROTOCOL_LIMITS.wsProactiveReconnectMs;
}

/** True when connection should send a lightweight ping before AWS API Gateway's 10-min idle timeout. */
export function shouldSendIdleHeartbeat(lastTrafficAtMs: number, nowMs: number): boolean {
  return nowMs - lastTrafficAtMs >= PROTOCOL_LIMITS.wsIdleHeartbeatMs;
}

/** Splits connection IDs into bounded concurrent batches per zone for safe fan-out. */
export function planZoneBatches(
  connections: readonly { readonly zoneId: string; readonly connectionId: string }[],
  batchSize: number = PROTOCOL_LIMITS.defaultFanOutBatchSize,
): ReadonlyMap<string, readonly (readonly string[])[]> {
  const size = Math.max(1, Math.floor(batchSize));
  const byZone = new Map<string, string[]>();
  for (const conn of connections) {
    const arr = byZone.get(conn.zoneId) ?? [];
    arr.push(conn.connectionId);
    byZone.set(conn.zoneId, arr);
  }

  const out = new Map<string, readonly (readonly string[])[]>();
  for (const [zoneId, ids] of byZone.entries()) {
    const batches: string[][] = [];
    for (let i = 0; i < ids.length; i += size) {
      batches.push(ids.slice(i, i + size));
    }
    out.set(zoneId, batches);
  }
  return out;
}
