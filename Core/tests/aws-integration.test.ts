import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AwsBackendAdapter,
  AwsRouteNotDeployedError,
  DEFAULT_AWS_DEV_CONFIG,
  DynamoKeys,
  buildIsolatedUploadKey,
  toExpiresAtEpochSeconds,
} from '../src/index.ts';

describe('AWS opticrowd-dev Integration Helpers & Adapter', () => {
  it('builds single-table DynamoDB keys and numeric expiresAt TTL seconds', () => {
    assert.deepEqual(DynamoKeys.event('evt_1'), { PK: 'EVENT#evt_1', SK: 'META' });
    assert.deepEqual(DynamoKeys.approvedMap('evt_1', 3), { PK: 'EVENT#evt_1', SK: 'MAP#0003' });
    assert.deepEqual(DynamoKeys.showManifest('evt_1', 12), { PK: 'EVENT#evt_1', SK: 'SHOW#0012' });
    assert.deepEqual(DynamoKeys.zoneParticipant('evt_1', 'ZONE_A', 'p_9'), {
      PK: 'EVENT#evt_1#ZONE#ZONE_A',
      SK: 'PARTICIPANT#p_9',
    });
    assert.equal(toExpiresAtEpochSeconds(1_797_700_000_000, 3600), 1_797_703_600);
    assert.equal(DEFAULT_AWS_DEV_CONFIG.ttlAttributeName, 'expiresAt');
  });

  it('isolates S3 upload keys strictly under uploads/* and rejects traversal', () => {
    const key = buildIsolatedUploadKey('evt_2027', 'sub_prajwal', 'a1b2c3d4e5f6', 'png');
    assert.equal(key, 'uploads/evt_2027/sub_prajwal/a1b2c3d4e5f6.png');
    assert.throws(() => buildIsolatedUploadKey('../bad', 'sub', 'a1b2c3d4', 'png'), /Invalid eventId/);
    assert.throws(() => buildIsolatedUploadKey('evt_1', 'sub', 'not-hex!', 'png'), /Invalid assetHash/);
  });

  it('calls GET /health cleanly and parses healthy status', async () => {
    const mockFetch: typeof fetch = async (input) => {
      assert.equal(String(input), `${DEFAULT_AWS_DEV_CONFIG.httpApiBaseUrl}/health`);
      return new Response(JSON.stringify({ status: 'healthy' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const adapter = new AwsBackendAdapter({ fetchImpl: mockFetch });
    const health = await adapter.checkHealth();
    assert.equal(health.ok, true);
    assert.equal(health.statusCode, 200);
  });

  it('fails closed cleanly on undeployed business routes', async () => {
    const adapter = new AwsBackendAdapter({
      fetchImpl: async () => new Response('{}', { status: 200 }),
    });
    await assert.rejects(() => adapter.getEvent(), AwsRouteNotDeployedError);
    await assert.rejects(() => adapter.broadcastControl('e', null, { t: 'STOP', v: 1, e: 2, x: 1 }), AwsRouteNotDeployedError);
  });

  it('maps records with deployed expiresAt TTL field (not legacy ttl)', () => {
    const adapter = new AwsBackendAdapter({
      fetchImpl: async () => new Response('{}', { status: 200 }),
    });
    const item = adapter.toDynamoEventItem(
      {
        eventId: 'evt_1',
        name: 'Demo',
        venue: 'Hall',
        joinCode: '2027',
        status: 'OPEN',
        authorityEpoch: 1,
        activeMapVersion: 1,
        activeShowVersion: 0,
        registrationEpoch: 1,
        createdAtMs: 1_797_700_000_000,
      },
      3600,
    );
    assert.equal(item['PK'], 'EVENT#evt_1');
    assert.equal(item['SK'], 'META');
    assert.equal(item['expiresAt'], 1_797_703_600);
    assert.equal('ttl' in item, false);
  });
});
