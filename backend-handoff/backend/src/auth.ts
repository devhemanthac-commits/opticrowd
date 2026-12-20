import crypto from 'node:crypto';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';

export interface AuthenticatedUser {
  readonly role: 'organizer' | 'participant';
  readonly sub: string;
  readonly email: string;
  readonly name: string;
  readonly groups: readonly string[];
}

export interface OrganizerIdentity extends AuthenticatedUser {
  readonly role: 'organizer';
}

export function hashOpaqueToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

export function extractBearerToken(event: APIGatewayProxyEventV2): string | null {
  const headers = event.headers ?? {};
  const raw = headers['authorization'] ?? headers['Authorization'];
  if (!raw || typeof raw !== 'string') return null;
  const m = /^Bearer\s+(.+)$/i.exec(raw.trim());
  return m ? m[1]!.trim() : null;
}

/**
 * Extracts verified Cognito JWT claims injected by API Gateway HTTP API v2
 * JWT authorizer. Never trusts client-supplied role fields or join codes.
 */
export function getAuthenticatedUser(event: APIGatewayProxyEventV2): AuthenticatedUser | null {
  const rc = event.requestContext as {
    authorizer?: {
      jwt?: {
        claims?: Record<string, unknown>;
      };
    };
  };
  const claims = rc?.authorizer?.jwt?.claims;
  if (!claims || typeof claims !== 'object') return null;

  const sub = typeof claims['sub'] === 'string' ? claims['sub'].trim() : '';
  if (!sub) return null;

  const rawGroups = claims['cognito:groups'];
  const groups: string[] = Array.isArray(rawGroups)
    ? rawGroups.map(String)
    : typeof rawGroups === 'string'
      ? rawGroups
          .replace(/^\[|\]$/g, '')
          .split(/[\s,]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  const email = typeof claims['email'] === 'string' ? claims['email'].trim().toLowerCase() : '';
  const rawName = typeof claims['name'] === 'string' ? claims['name'].trim() : '';
  const name = rawName || (email ? email.split('@')[0]! : 'User');
  const role: 'organizer' | 'participant' = groups.includes('organizer') ? 'organizer' : 'participant';

  return { role, sub, email, name, groups };
}

/**
 * Extracts verified Cognito JWT organizer claims injected by API Gateway HTTP API v2
 * JWT authorizer (`pgck8e`). NEVER trusts client-supplied role fields or join codes.
 */
export function getOrganizerIdentity(event: APIGatewayProxyEventV2): OrganizerIdentity | null {
  const user = getAuthenticatedUser(event);
  if (!user || !user.groups.includes('organizer')) {
    return null;
  }
  return { ...user, role: 'organizer' };
}

export function isEventOwner(identity: OrganizerIdentity, ownerSub: string): boolean {
  return identity.role === 'organizer' && identity.sub === ownerSub;
}
