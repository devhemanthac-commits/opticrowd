import type {
  CameraSessionItem,
  CodeIndexItem,
  EventMetaItem,
  MapDraftItem,
  MapVersionItem,
  OrgEventSummaryItem,
  SlotClaimItem,
  SlotId,
  UserJoinedEventItem,
  UserProfileItem,
} from './types.ts';
import { Keys } from './types.ts';

export class ConditionalCheckFailedError extends Error {
  constructor(message = 'CONDITION_CHECK_FAILED') {
    super(message);
    this.name = 'ConditionalCheckFailedError';
  }
}

/**
 * Authoritative single-table DynamoDB store interface.
 * Every operation uses consistent reads and conditional/transactional writes —
 * zero Lambda process-memory state is ever trusted.
 */
export interface SyncStore {
  getCodeIndex(code: string): Promise<CodeIndexItem | null>;
  getEventMeta(eventId: string): Promise<EventMetaItem | null>;
  getSlots(eventId: string): Promise<SlotClaimItem[]>;
  getSlot(eventId: string, slot: SlotId): Promise<SlotClaimItem | null>;
  createEventTransactional(meta: EventMetaItem, codeItem: CodeIndexItem): Promise<void>;
  updateEventTransactional(
    nextMeta: EventMetaItem,
    oldCode: string | null,
    newCodeItem: CodeIndexItem | null,
  ): Promise<void>;
  putEventMetaIfEpochMatches(
    item: EventMetaItem,
    expectedEpoch: number,
    expectedShowStatus?: EventMetaItem['showStatus'],
  ): Promise<void>;
  claimSlotConditional(item: SlotClaimItem, expectedPrevParticipantId: string | null): Promise<void>;
  updateSlotConditional(item: SlotClaimItem, expectedParticipantId: string): Promise<void>;
  releaseSlotConditional(eventId: string, slot: SlotId, expectedParticipantId: string, nowMs: number, expiresAt: number): Promise<void>;
  putCameraSession(item: CameraSessionItem): Promise<void>;
  getCameraSession(eventId: string, sessionId: string): Promise<CameraSessionItem | null>;
  getCameraSessions(eventId: string): Promise<CameraSessionItem[]>;
  pairCameraSessionConditional(
    eventId: string,
    sessionId: string,
    pairingCodeHash: string,
    cameraTokenHash: string,
    nowMs: number,
  ): Promise<void>;
  closeCameraSession(eventId: string, sessionId: string): Promise<void>;
  updateCameraSessionSeqConditional(
    eventId: string,
    sessionId: string,
    nextSeq: number,
    scanAtMs: number,
    baselineAnchors?: { anchorId: number; u: number; v: number }[] | null,
  ): Promise<void>;
  getMapDraft(eventId: string): Promise<MapDraftItem | null>;
  putMapDraft(item: MapDraftItem): Promise<void>;
  getMapVersion(eventId: string, version: number): Promise<MapVersionItem | null>;
  approveMapTransactional(
    nextMeta: EventMetaItem,
    expectedEpoch: number,
    expectedMapVersion: number,
    mapVersionItem: MapVersionItem,
    updatedSlots: readonly SlotClaimItem[],
  ): Promise<void>;
  getUserProfile(sub: string): Promise<UserProfileItem | null>;
  putUserProfile(item: UserProfileItem): Promise<void>;
  listOrgEvents(ownerSub: string): Promise<OrgEventSummaryItem[]>;
  putOrgEventSummary(ownerSub: string, item: OrgEventSummaryItem): Promise<void>;
  scanOwnerEventsFallback(ownerSub: string): Promise<EventMetaItem[]>;
  listUserJoinedEvents(sub: string): Promise<UserJoinedEventItem[]>;
  putUserJoinedEvent(item: UserJoinedEventItem): Promise<void>;
  deleteUserJoinedEvent(sub: string, eventId: string): Promise<void>;
}

/**
 * Production DynamoDB DocumentClient adapter (uses AWS SDK v3 bundled in Node.js 24 Lambda runtime).
 * Loaded dynamically so unit tests run cleanly without AWS SDK installed locally.
 */
export async function createDynamoSyncStore(tableName: string): Promise<SyncStore> {
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
  const {
    DynamoDBDocumentClient,
    DeleteCommand,
    GetCommand,
    PutCommand,
    QueryCommand,
    ScanCommand,
    TransactWriteCommand,
    UpdateCommand,
  } = await import('@aws-sdk/lib-dynamodb');

  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
    marshallOptions: { removeUndefinedValues: true },
  });

  const isCondErr = (err: unknown): boolean => {
    if (!err || typeof err !== 'object') return false;
    const name = (err as { name?: string }).name;
    return name === 'ConditionalCheckFailedException' || name === 'TransactionCanceledException';
  };

  return {
    async getCodeIndex(code) {
      const res = await ddb.send(new GetCommand({
        TableName: tableName,
        Key: Keys.codeIndex(code),
        ConsistentRead: true,
      }));
      return (res.Item as CodeIndexItem | undefined) ?? null;
    },

    async getEventMeta(eventId) {
      const res = await ddb.send(new GetCommand({
        TableName: tableName,
        Key: Keys.eventMeta(eventId),
        ConsistentRead: true,
      }));
      return (res.Item as EventMetaItem | undefined) ?? null;
    },

    async getSlots(eventId) {
      const res = await ddb.send(new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: {
          ':pk': `EVENT#${eventId}`,
          ':prefix': 'SLOT#',
        },
        ConsistentRead: true,
      }));
      return (res.Items as SlotClaimItem[] | undefined) ?? [];
    },

    async getSlot(eventId, slot) {
      const res = await ddb.send(new GetCommand({
        TableName: tableName,
        Key: Keys.slot(eventId, slot),
        ConsistentRead: true,
      }));
      return (res.Item as SlotClaimItem | undefined) ?? null;
    },

    async createEventTransactional(meta, codeItem) {
      try {
        await ddb.send(new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: tableName,
                Item: meta,
                ConditionExpression: 'attribute_not_exists(PK)',
              },
            },
            {
              Put: {
                TableName: tableName,
                Item: codeItem,
                ConditionExpression: 'attribute_not_exists(PK)',
              },
            },
          ],
        }));
      } catch (err) {
        if (isCondErr(err)) throw new ConditionalCheckFailedError('EVENT_OR_CODE_EXISTS');
        throw err;
      }
    },

    async updateEventTransactional(nextMeta, oldCode, newCodeItem) {
      try {
        const items: Record<string, unknown>[] = [
          {
            Put: {
              TableName: tableName,
              Item: nextMeta,
              ConditionExpression: 'attribute_exists(PK) AND ownerSub = :owner',
              ExpressionAttributeValues: { ':owner': nextMeta.ownerSub },
            },
          },
        ];
        if (newCodeItem && oldCode && oldCode !== newCodeItem.joinCode) {
          items.push({
            Delete: {
              TableName: tableName,
              Key: Keys.codeIndex(oldCode),
              ConditionExpression: 'eventId = :eid',
              ExpressionAttributeValues: { ':eid': nextMeta.eventId },
            },
          });
          items.push({
            Put: {
              TableName: tableName,
              Item: newCodeItem,
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          });
        }
        await ddb.send(new TransactWriteCommand({ TransactItems: items as never }));
      } catch (err) {
        if (isCondErr(err)) throw new ConditionalCheckFailedError('UPDATE_CONFLICT');
        throw err;
      }
    },

    async putEventMetaIfEpochMatches(item, expectedEpoch, expectedShowStatus) {
      try {
        const input: Record<string, unknown> = {
          TableName: tableName,
          Item: item,
          ConditionExpression: expectedShowStatus
            ? 'authorityEpoch = :expectedEpoch AND showStatus = :expectedStatus'
            : 'authorityEpoch = :expectedEpoch',
          ExpressionAttributeValues: expectedShowStatus
            ? { ':expectedEpoch': expectedEpoch, ':expectedStatus': expectedShowStatus }
            : { ':expectedEpoch': expectedEpoch },
        };
        await ddb.send(new PutCommand(input));
      } catch (err) {
        if (isCondErr(err)) throw new ConditionalCheckFailedError('EPOCH_CONFLICT');
        throw err;
      }
    },

    async claimSlotConditional(item, expectedPrevParticipantId) {
      try {
        if (expectedPrevParticipantId) {
          await ddb.send(new PutCommand({
            TableName: tableName,
            Item: item,
            ConditionExpression: 'participantId = :pid',
            ExpressionAttributeValues: { ':pid': expectedPrevParticipantId },
          }));
        } else {
          await ddb.send(new PutCommand({
            TableName: tableName,
            Item: item,
            ConditionExpression: 'attribute_not_exists(PK) OR #st = :left',
            ExpressionAttributeNames: { '#st': 'status' },
            ExpressionAttributeValues: { ':left': 'LEFT' },
          }));
        }
      } catch (err) {
        if (isCondErr(err)) throw new ConditionalCheckFailedError('SLOT_ALREADY_CLAIMED');
        throw err;
      }
    },

    async updateSlotConditional(item, expectedParticipantId) {
      try {
        await ddb.send(new PutCommand({
          TableName: tableName,
          Item: item,
          ConditionExpression: 'participantId = :pid AND #st = :active',
          ExpressionAttributeNames: { '#st': 'status' },
          ExpressionAttributeValues: { ':pid': expectedParticipantId, ':active': 'ACTIVE' },
        }));
      } catch (err) {
        if (isCondErr(err)) throw new ConditionalCheckFailedError('SLOT_SESSION_REVOKED');
        throw err;
      }
    },

    async releaseSlotConditional(eventId, slot, expectedParticipantId, nowMs, expiresAt) {
      try {
        await ddb.send(new UpdateCommand({
          TableName: tableName,
          Key: Keys.slot(eventId, slot),
          UpdateExpression: 'SET #st = :left, guestTokenHash = :empty, markerId = :null, approvedPos = :null, positionStale = :false, motionState = :stat, trackingState = :norm, lastPoseSeq = :null, lastPoseAtMs = :null, userSub = :null, displayName = :null, lastSeenAtMs = :now, expiresAt = :exp',
          ConditionExpression: 'participantId = :pid',
          ExpressionAttributeNames: { '#st': 'status' },
          ExpressionAttributeValues: {
            ':left': 'LEFT',
            ':empty': '',
            ':null': null,
            ':false': false,
            ':stat': 'STATIONARY',
            ':norm': 'normal',
            ':now': nowMs,
            ':exp': expiresAt,
            ':pid': expectedParticipantId,
          },
        }));
      } catch (err) {
        if (isCondErr(err)) throw new ConditionalCheckFailedError('SLOT_RELEASE_CONFLICT');
        throw err;
      }
    },

    async putCameraSession(item) {
      await ddb.send(new PutCommand({
        TableName: tableName,
        Item: item,
        ConditionExpression: 'attribute_not_exists(PK)',
      }));
    },

    async getCameraSession(eventId, sessionId) {
      const res = await ddb.send(new GetCommand({
        TableName: tableName,
        Key: Keys.cameraSession(eventId, sessionId),
        ConsistentRead: true,
      }));
      return (res.Item as CameraSessionItem | undefined) ?? null;
    },

    async getCameraSessions(eventId) {
      const res = await ddb.send(new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: {
          ':pk': `EVENT#${eventId}`,
          ':prefix': 'CAMSESS#',
        },
        ConsistentRead: true,
      }));
      return (res.Items as CameraSessionItem[] | undefined) ?? [];
    },

    async pairCameraSessionConditional(eventId, sessionId, pairingCodeHash, cameraTokenHash, nowMs) {
      try {
        await ddb.send(new UpdateCommand({
          TableName: tableName,
          Key: Keys.cameraSession(eventId, sessionId),
          UpdateExpression: 'SET pairingUsed = :true, cameraTokenHash = :tokHash',
          ConditionExpression: '#st = :open AND pairingUsed = :false AND pairingCodeHash = :codeHash AND expiresAtMs > :now',
          ExpressionAttributeNames: { '#st': 'status' },
          ExpressionAttributeValues: {
            ':true': true,
            ':false': false,
            ':open': 'OPEN',
            ':codeHash': pairingCodeHash,
            ':tokHash': cameraTokenHash,
            ':now': nowMs,
          },
        }));
      } catch (err) {
        if (isCondErr(err)) throw new ConditionalCheckFailedError('PAIRING_CONFLICT');
        throw err;
      }
    },

    async closeCameraSession(eventId, sessionId) {
      await ddb.send(new UpdateCommand({
        TableName: tableName,
        Key: Keys.cameraSession(eventId, sessionId),
        UpdateExpression: 'SET #st = :closed, cameraTokenHash = :empty',
        ExpressionAttributeNames: { '#st': 'status' },
        ExpressionAttributeValues: { ':closed': 'CLOSED', ':empty': '' },
      }));
    },

    async updateCameraSessionSeqConditional(eventId, sessionId, nextSeq, scanAtMs, baselineAnchors) {
      try {
        await ddb.send(new UpdateCommand({
          TableName: tableName,
          Key: Keys.cameraSession(eventId, sessionId),
          UpdateExpression: baselineAnchors !== undefined
            ? 'SET lastSeq = :seq, lastScanAtMs = :now, baselineAnchors = :anc'
            : 'SET lastSeq = :seq, lastScanAtMs = :now',
          ConditionExpression: '#st = :open AND lastSeq < :seq',
          ExpressionAttributeNames: { '#st': 'status' },
          ExpressionAttributeValues: baselineAnchors !== undefined
            ? { ':open': 'OPEN', ':seq': nextSeq, ':now': scanAtMs, ':anc': baselineAnchors }
            : { ':open': 'OPEN', ':seq': nextSeq, ':now': scanAtMs },
        }));
      } catch (err) {
        if (isCondErr(err)) throw new ConditionalCheckFailedError('STALE_CAMERA_SEQ');
        throw err;
      }
    },

    async getMapDraft(eventId) {
      const res = await ddb.send(new GetCommand({
        TableName: tableName,
        Key: Keys.mapDraft(eventId),
        ConsistentRead: true,
      }));
      return (res.Item as MapDraftItem | undefined) ?? null;
    },

    async putMapDraft(item) {
      await ddb.send(new PutCommand({
        TableName: tableName,
        Item: item,
      }));
    },

    async getMapVersion(eventId, version) {
      const res = await ddb.send(new GetCommand({
        TableName: tableName,
        Key: Keys.mapVersion(eventId, version),
        ConsistentRead: true,
      }));
      return (res.Item as MapVersionItem | undefined) ?? null;
    },

    async approveMapTransactional(nextMeta, expectedEpoch, expectedMapVersion, mapVersionItem, updatedSlots) {
      try {
        const items: Record<string, unknown>[] = [
          {
            Put: {
              TableName: tableName,
              Item: nextMeta,
              ConditionExpression: 'authorityEpoch = :ep AND mapVersion = :mv',
              ExpressionAttributeValues: {
                ':ep': expectedEpoch,
                ':mv': expectedMapVersion,
              },
            },
          },
          {
            Put: {
              TableName: tableName,
              Item: mapVersionItem,
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
          {
            Delete: {
              TableName: tableName,
              Key: Keys.mapDraft(nextMeta.eventId),
            },
          },
        ];
        for (const s of updatedSlots) {
          items.push({
            Put: {
              TableName: tableName,
              Item: s,
              ConditionExpression: 'participantId = :pid AND #st = :active',
              ExpressionAttributeNames: { '#st': 'status' },
              ExpressionAttributeValues: { ':pid': s.participantId, ':active': 'ACTIVE' },
            },
          });
        }
        await ddb.send(new TransactWriteCommand({ TransactItems: items as never }));
      } catch (err) {
        if (isCondErr(err)) throw new ConditionalCheckFailedError('MAP_APPROVE_CONFLICT');
        throw err;
      }
    },

    async getUserProfile(sub) {
      const res = await ddb.send(new GetCommand({
        TableName: tableName,
        Key: Keys.userProfile(sub),
        ConsistentRead: true,
      }));
      return (res.Item as UserProfileItem | undefined) ?? null;
    },

    async putUserProfile(item) {
      await ddb.send(new PutCommand({
        TableName: tableName,
        Item: item,
      }));
    },

    async listOrgEvents(ownerSub) {
      const res = await ddb.send(new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: {
          ':pk': `USER#${ownerSub}`,
          ':prefix': 'ORG_EVENT#',
        },
        ConsistentRead: true,
      }));
      return ((res.Items as OrgEventSummaryItem[] | undefined) ?? []).sort(
        (a, b) => b.updatedAtMs - a.updatedAtMs,
      );
    },

    async putOrgEventSummary(_ownerSub, item) {
      await ddb.send(new PutCommand({
        TableName: tableName,
        Item: item,
      }));
    },

    async scanOwnerEventsFallback(ownerSub) {
      const out: EventMetaItem[] = [];
      let startKey: Record<string, unknown> | undefined;
      do {
        const res = await ddb.send(new ScanCommand({
          TableName: tableName,
          FilterExpression: 'SK = :meta AND ownerSub = :owner',
          ExpressionAttributeValues: {
            ':meta': 'META',
            ':owner': ownerSub,
          },
          ExclusiveStartKey: startKey,
        }));
        const items = (res.Items as EventMetaItem[] | undefined) ?? [];
        out.push(...items);
        startKey = res.LastEvaluatedKey as Record<string, unknown> | undefined;
      } while (startKey);
      return out.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    },

    async listUserJoinedEvents(sub) {
      const res = await ddb.send(new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: {
          ':pk': `USER#${sub}`,
          ':prefix': 'JOINED#',
        },
        ConsistentRead: true,
      }));
      return ((res.Items as UserJoinedEventItem[] | undefined) ?? []).sort(
        (a, b) => b.joinedAtMs - a.joinedAtMs,
      );
    },

    async putUserJoinedEvent(item) {
      await ddb.send(new PutCommand({
        TableName: tableName,
        Item: item,
      }));
    },

    async deleteUserJoinedEvent(sub, eventId) {
      await ddb.send(new DeleteCommand({
        TableName: tableName,
        Key: Keys.userJoinedEvent(sub, eventId),
      }));
    },
  };
}
