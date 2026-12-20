// Non-secret AWS development environment identifiers from backend handoff (API_HANDOFF.txt).
// Stack: opticrowd-dev | Region: ap-southeast-2
// SECURITY: These identifiers do NOT grant access by themselves.
// NEVER put IAM access keys, secret keys, or client secrets in client code or Git.

export interface OptiCrowdAwsConfig {
  readonly region: string;
  readonly httpApiBaseUrl: string;
  readonly websocketUrl: string;
  readonly cognitoUserPoolId: string;
  readonly cognitoClientId: string;
  readonly attendeeClientId: string;
  readonly cognitoIssuer: string;
  readonly dynamoDbTableName: string;
  readonly assetsBucketName: string;
  readonly bedrockModelId: string;
  readonly ttlAttributeName: 'expiresAt';
  readonly allowedUploadPrefix: 'uploads/';
  readonly httpJwtAuthorizerId: string;
}

export const DEFAULT_AWS_DEV_CONFIG: OptiCrowdAwsConfig = {
  region: 'ap-southeast-2',
  httpApiBaseUrl: 'https://x11ohgyrkd.execute-api.ap-southeast-2.amazonaws.com',
  websocketUrl: 'wss://wibyq9zgf3.execute-api.ap-southeast-2.amazonaws.com/dev',
  cognitoUserPoolId: 'ap-southeast-2_mPltWx5Ji',
  cognitoClientId: '67gr8tlfq8cf2cc3et1ffkkvsj',
  attendeeClientId: '1t57ovim6vcc3rlnpmob588q16',
  cognitoIssuer: 'https://cognito-idp.ap-southeast-2.amazonaws.com/ap-southeast-2_mPltWx5Ji',
  dynamoDbTableName: 'opticrowd-dev-DataTable-7PI838HLG8NH',
  assetsBucketName: 'opticrowd-dev-assetsbucket-vah9nzwosdw9',
  bedrockModelId: 'amazon.nova-micro-v1:0',
  ttlAttributeName: 'expiresAt',
  allowedUploadPrefix: 'uploads/',
  httpJwtAuthorizerId: 'pgck8e',
};

/**
 * Exact deployed single-table DynamoDB key builders matching:
 * PK (String), SK (String), TTL attribute `expiresAt` (numeric Unix epoch seconds).
 */
export const DynamoKeys = {
  event: (eventId: string) => ({
    PK: `EVENT#${eventId}`,
    SK: 'META',
  }),
  approvedMap: (eventId: string, mapVersion: number) => ({
    PK: `EVENT#${eventId}`,
    SK: `MAP#${String(mapVersion).padStart(4, '0')}`,
  }),
  showManifest: (eventId: string, showVersion: number) => ({
    PK: `EVENT#${eventId}`,
    SK: `SHOW#${String(showVersion).padStart(4, '0')}`,
  }),
  zoneParticipant: (eventId: string, zoneId: string, participantId: string) => ({
    PK: `EVENT#${eventId}#ZONE#${zoneId}`,
    SK: `PARTICIPANT#${participantId}`,
  }),
  cameraSession: (eventId: string, zoneId: string, cameraSessionId: string) => ({
    PK: `EVENT#${eventId}#ZONE#${zoneId}`,
    SK: `CAM_SESSION#${cameraSessionId}`,
  }),
  markerLease: (eventId: string, zoneId: string, markerId: number) => ({
    PK: `EVENT#${eventId}#ZONE#${zoneId}`,
    SK: `MARKER#${String(markerId).padStart(3, '0')}`,
  }),
  auditEntry: (eventId: string, timestampMs: number, suffix: string) => ({
    PK: `EVENT#${eventId}`,
    SK: `AUDIT#${String(timestampMs).padStart(13, '0')}#${suffix}`,
  }),
} as const;

/** Converts millisecond timestamp + TTL seconds to DynamoDB `expiresAt` Unix epoch seconds. */
export function toExpiresAtEpochSeconds(nowMs: number, ttlSeconds: number): number {
  return Math.floor(nowMs / 1000) + Math.max(60, Math.floor(ttlSeconds));
}

const SAFE_SEGMENT = /^[A-Za-z0-9_-]{1,64}$/;
const ALLOWED_UPLOAD_EXT = new Set(['png', 'jpg', 'jpeg', 'webp']);

/**
 * Builds a strictly isolated S3 object key under `uploads/*` matching
 * `opticrowd-dev-FutureUploadPolicy-6M1NOC2IaL8M` (PutObject under uploads/* only).
 */
export function buildIsolatedUploadKey(
  eventId: string,
  ownerSub: string,
  assetHash: string,
  format: 'png' | 'jpeg' | 'webp',
): string {
  if (!SAFE_SEGMENT.test(eventId)) throw new Error(`Invalid eventId for S3 key: "${eventId}"`);
  if (!SAFE_SEGMENT.test(ownerSub)) throw new Error(`Invalid ownerSub for S3 key: "${ownerSub}"`);
  if (!/^[a-f0-9]{8,64}$/i.test(assetHash)) throw new Error(`Invalid assetHash for S3 key: "${assetHash}"`);
  if (!ALLOWED_UPLOAD_EXT.has(format)) throw new Error(`Disallowed upload format: "${format}"`);
  return `uploads/${eventId}/${ownerSub}/${assetHash.toLowerCase()}.${format}`;
}
