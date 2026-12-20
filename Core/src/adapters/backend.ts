// Swappable backend adapter interface + full InMemoryMockBackend.
// When your backend developer provides real AWS API Gateway HTTP/WS endpoints
// and final DynamoDB schemas later, implement OptiCrowdBackendAdapter in one
// new file (e.g. awsAdapter.ts) without changing any core processing logic.

import type {
  ApprovedMapVersion,
  CompactControlMessage,
  EventRecord,
  ParticipantRecord,
  ShowManifest,
} from '../contracts/types.ts';

export interface BackendBroadcastResult {
  readonly sentCount: number;
  readonly staleConnectionIds: readonly string[];
}

export interface OptiCrowdBackendAdapter {
  saveEvent(event: EventRecord): Promise<void>;
  getEvent(eventId: string): Promise<EventRecord | null>;

  saveParticipant(participant: ParticipantRecord): Promise<void>;
  listParticipants(eventId: string, zoneId?: string): Promise<readonly ParticipantRecord[]>;

  saveApprovedMap(map: ApprovedMapVersion): Promise<void>;
  getApprovedMap(eventId: string, mapVersion: number): Promise<ApprovedMapVersion | null>;

  saveShowManifest(manifest: ShowManifest): Promise<void>;
  getShowManifest(eventId: string, showVersion: number): Promise<ShowManifest | null>;

  broadcastControl(
    eventId: string,
    zoneId: string | null,
    msg: CompactControlMessage,
  ): Promise<BackendBroadcastResult>;

  getAuditLog(eventId: string): Promise<readonly AuditEntry[]>;
  appendAudit(entry: AuditEntry): Promise<void>;
}

export interface AuditEntry {
  readonly eventId: string;
  readonly timestampMs: number;
  readonly actor: string;
  readonly action: string;
  readonly detail: string;
}

export class InMemoryMockBackend implements OptiCrowdBackendAdapter {
  private readonly events = new Map<string, EventRecord>();
  private readonly participants = new Map<string, ParticipantRecord>(); // `${eventId}#${participantId}`
  private readonly maps = new Map<string, ApprovedMapVersion>(); // `${eventId}#${mapVersion}`
  private readonly shows = new Map<string, ShowManifest>(); // `${eventId}#${showVersion}`
  private readonly audits = new Map<string, AuditEntry[]>();
  private readonly messageLog: { eventId: string; zoneId: string | null; msg: CompactControlMessage }[] = [];

  getSentMessages(): readonly { readonly eventId: string; readonly zoneId: string | null; readonly msg: CompactControlMessage }[] {
    return this.messageLog;
  }

  async saveEvent(event: EventRecord): Promise<void> {
    this.events.set(event.eventId, event);
  }

  async getEvent(eventId: string): Promise<EventRecord | null> {
    return this.events.get(eventId) ?? null;
  }

  async saveParticipant(participant: ParticipantRecord): Promise<void> {
    this.participants.set(`${participant.eventId}#${participant.participantId}`, participant);
  }

  async listParticipants(eventId: string, zoneId?: string): Promise<readonly ParticipantRecord[]> {
    const out: ParticipantRecord[] = [];
    const prefix = `${eventId}#`;
    for (const [k, p] of this.participants.entries()) {
      if (!k.startsWith(prefix)) continue;
      if (zoneId && p.zoneId !== zoneId) continue;
      out.push(p);
    }
    return out;
  }

  async saveApprovedMap(map: ApprovedMapVersion): Promise<void> {
    this.maps.set(`${map.eventId}#${map.mapVersion}`, map);
  }

  async getApprovedMap(eventId: string, mapVersion: number): Promise<ApprovedMapVersion | null> {
    return this.maps.get(`${eventId}#${mapVersion}`) ?? null;
  }

  async saveShowManifest(manifest: ShowManifest): Promise<void> {
    this.shows.set(`${manifest.eventId}#${manifest.showVersion}`, manifest);
  }

  async getShowManifest(eventId: string, showVersion: number): Promise<ShowManifest | null> {
    return this.shows.get(`${eventId}#${showVersion}`) ?? null;
  }

  async broadcastControl(
    eventId: string,
    zoneId: string | null,
    msg: CompactControlMessage,
  ): Promise<BackendBroadcastResult> {
    this.messageLog.push({ eventId, zoneId, msg });
    const targets = await this.listParticipants(eventId, zoneId ?? undefined);
    let sentCount = 0;
    const staleConnectionIds: string[] = [];
    for (const p of targets) {
      if (p.connected && p.connectionId) {
        sentCount++;
      } else if (p.connectionId) {
        staleConnectionIds.push(p.connectionId);
      }
    }
    return { sentCount, staleConnectionIds };
  }

  async getAuditLog(eventId: string): Promise<readonly AuditEntry[]> {
    return this.audits.get(eventId) ?? [];
  }

  async appendAudit(entry: AuditEntry): Promise<void> {
    const list = this.audits.get(entry.eventId) ?? [];
    list.push(entry);
    this.audits.set(entry.eventId, list);
  }
}
