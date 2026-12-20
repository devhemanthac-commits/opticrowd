// AWS HTTP/WebSocket adapter connecting OptiCrowd Core to the deployed
// `opticrowd-dev` stack (ap-southeast-2).
//
// Current deployment status (per API_HANDOFF.txt verified 2026-12-20):
// - LIVE NOW:  GET /health -> 200 {"status":"healthy"}
// - LIVE NOW:  WebSocket $connect (IAM SigV4) + ping -> {"action":"pong"}
// - PENDING:   JWT-protected HTTP business routes (events/maps/shows/uploads)
//              & temporary mobile/browser WebSocket credential issuance.
//
// For any route not yet deployed on API Gateway, this adapter throws an explicit
// NOT_DEPLOYED error (never fakes success or silently mutates data).

import type {
  ApprovedMapVersion,
  CompactControlMessage,
  EventRecord,
  ParticipantRecord,
  ShowManifest,
} from '../contracts/types.ts';
import type {
  AuditEntry,
  BackendBroadcastResult,
  OptiCrowdBackendAdapter,
} from './backend.ts';
import {
  DEFAULT_AWS_DEV_CONFIG,
  DynamoKeys,
  toExpiresAtEpochSeconds,
  type OptiCrowdAwsConfig,
} from '../config/awsConfig.ts';

export interface AwsHealthCheckResult {
  readonly ok: boolean;
  readonly statusCode: number;
  readonly latencyMs: number;
  readonly body: unknown;
  readonly error?: string;
}

export interface AwsAdapterOptions {
  readonly config?: OptiCrowdAwsConfig;
  /** Optional Cognito JWT ID/Access token provider (for future attached JWT authorizer routes). */
  readonly getAuthToken?: () => Promise<string | null>;
  /** Custom fetch override for unit tests. */
  readonly fetchImpl?: typeof fetch;
  /** Timeout in ms for HTTP calls. */
  readonly timeoutMs?: number;
}

export class AwsRouteNotDeployedError extends Error {
  readonly route: string;
  constructor(route: string) {
    super(
      `AWS route "${route}" is not yet deployed on opticrowd-dev (only GET /health and SigV4 WS ping are live). Keep InMemoryMockBackend active for local demos.`,
    );
    this.name = 'AwsRouteNotDeployedError';
    this.route = route;
  }
}

export class AwsBackendAdapter implements OptiCrowdBackendAdapter {
  readonly config: OptiCrowdAwsConfig;
  private readonly getAuthToken: (() => Promise<string | null>) | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: AwsAdapterOptions = {}) {
    this.config = options.config ?? DEFAULT_AWS_DEV_CONFIG;
    this.getAuthToken = options.getAuthToken;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = options.timeoutMs ?? 6000;
  }

  /**
   * Calls the REAL deployed public health endpoint:
   * GET https://x11ohgyrkd.execute-api.ap-southeast-2.amazonaws.com/health
   */
  async checkHealth(): Promise<AwsHealthCheckResult> {
    const url = `${this.config.httpApiBaseUrl.replace(/\/$/, '')}/health`;
    const start = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await this.fetchImpl(url, {
        method: 'GET',
        headers: { accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      });
      const latencyMs = Math.round(performance.now() - start);
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      const healthyBody =
        typeof body === 'object' && body !== null && (body as { status?: unknown }).status === 'healthy';
      return {
        ok: res.ok && healthyBody,
        statusCode: res.status,
        latencyMs,
        body,
        ...(!res.ok ? { error: `HTTP ${res.status}` } : {}),
      };
    } catch (err) {
      const latencyMs = Math.round(performance.now() - start);
      const message = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        statusCode: 0,
        latencyMs,
        body: null,
        error: message,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Builds a DynamoDB-ready Event item using the deployed PK / SK / expiresAt contract. */
  toDynamoEventItem(event: EventRecord, ttlSeconds = 7 * 24 * 3600): Record<string, unknown> {
    return {
      ...DynamoKeys.event(event.eventId),
      entityType: 'EVENT',
      ...event,
      expiresAt: toExpiresAtEpochSeconds(event.createdAtMs, ttlSeconds),
    };
  }

  /** Builds a DynamoDB-ready Participant draft item using deployed PK / SK / expiresAt contract. */
  toDynamoParticipantItem(participant: ParticipantRecord, ttlSeconds = 24 * 3600): Record<string, unknown> {
    return {
      ...DynamoKeys.zoneParticipant(participant.eventId, participant.zoneId, participant.participantId),
      entityType: 'ZONE_PARTICIPANT_MAP_DRAFT',
      ...participant,
      expiresAt: toExpiresAtEpochSeconds(participant.updatedAtMs, ttlSeconds),
    };
  }

  /** Builds a DynamoDB-ready immutable ApprovedMapVersion item. */
  toDynamoApprovedMapItem(map: ApprovedMapVersion): Record<string, unknown> {
    return {
      ...DynamoKeys.approvedMap(map.eventId, map.mapVersion),
      entityType: 'APPROVED_MAP_VERSION',
      ...map,
    };
  }

  /** Builds a DynamoDB-ready ShowManifest item. */
  toDynamoShowManifestItem(manifest: ShowManifest): Record<string, unknown> {
    return {
      ...DynamoKeys.showManifest(manifest.eventId, manifest.showVersion),
      entityType: 'SHOW_MANIFEST',
      ...manifest,
    };
  }

  /** Builds authorization header helper for future JWT-protected HTTP routes. */
  async buildAuthHeaders(): Promise<Record<string, string>> {
    const token = await this.getAuthToken?.();
    if (!token) return {};
    return { authorization: `Bearer ${token}` };
  }

  async saveEvent(): Promise<void> {
    throw new AwsRouteNotDeployedError('POST /events');
  }
  async getEvent(): Promise<EventRecord | null> {
    throw new AwsRouteNotDeployedError('GET /events/{id}');
  }
  async saveParticipant(): Promise<void> {
    throw new AwsRouteNotDeployedError('POST /events/{id}/join | maps/observations');
  }
  async listParticipants(): Promise<readonly ParticipantRecord[]> {
    throw new AwsRouteNotDeployedError('GET /events/{id}/participants');
  }
  async saveApprovedMap(): Promise<void> {
    throw new AwsRouteNotDeployedError('POST /events/{id}/maps');
  }
  async getApprovedMap(): Promise<ApprovedMapVersion | null> {
    throw new AwsRouteNotDeployedError('GET /events/{id}/maps/{version}');
  }
  async saveShowManifest(): Promise<void> {
    throw new AwsRouteNotDeployedError('POST /events/{id}/shows/draft');
  }
  async getShowManifest(): Promise<ShowManifest | null> {
    throw new AwsRouteNotDeployedError('GET /shows/{version}/manifest');
  }
  async broadcastControl(
    _eventId: string,
    _zoneId: string | null,
    _msg: CompactControlMessage,
  ): Promise<BackendBroadcastResult> {
    throw new AwsRouteNotDeployedError('WS PREPARE/COMMIT/STOP fan-out');
  }
  async getAuditLog(): Promise<readonly AuditEntry[]> {
    throw new AwsRouteNotDeployedError('GET /events/{id}/audit');
  }
  async appendAudit(): Promise<void> {
    throw new AwsRouteNotDeployedError('POST /events/{id}/audit');
  }
}
