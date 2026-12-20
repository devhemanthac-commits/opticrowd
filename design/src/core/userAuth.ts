import {
  DEFAULT_AWS_DEV_CONFIG,
  createCognitoAuth,
  type CognitoAuthSession,
} from '../../../Core/src/index.ts';

export const userCognitoAuth = createCognitoAuth({
  region: DEFAULT_AWS_DEV_CONFIG.region,
  clientId: DEFAULT_AWS_DEV_CONFIG.attendeeClientId,
  storageKey: 'opticrowd_user_cognito_v1',
});

export interface UserJoinedEventSummary {
  readonly eventId: string;
  readonly joinCode: string;
  readonly eventName: string;
  readonly venue: string;
  readonly slot: 'TL' | 'TR' | 'BL' | 'BR';
  readonly markerId: number | null;
  readonly joinedAtMs: number;
}

export interface UserAccountMe {
  readonly profile: {
    readonly sub: string;
    readonly email: string;
    readonly displayName: string;
    readonly role: 'organizer' | 'participant';
    readonly groups: readonly string[];
    readonly updatedAtMs: number;
  };
  readonly joinedEvents: readonly UserJoinedEventSummary[];
}

export async function fetchUserMe(apiBase: string, session: CognitoAuthSession): Promise<{
  me: UserAccountMe;
  session: CognitoAuthSession;
}> {
  const { idToken, session: nextSession } = await userCognitoAuth.ensureValidIdToken(session);
  const res = await fetch(`${apiBase.replace(/\/+$/, '')}/me`, {
    method: 'GET',
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${idToken}`,
    },
  });
  const json = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(json['message'] || json['error'] || `HTTP ${res.status}`));
  }
  return {
    me: json as unknown as UserAccountMe,
    session: nextSession,
  };
}

export async function updateUserDisplayName(
  apiBase: string,
  session: CognitoAuthSession,
  displayName: string,
): Promise<UserAccountMe['profile']> {
  const { idToken } = await userCognitoAuth.ensureValidIdToken(session);
  const res = await fetch(`${apiBase.replace(/\/+$/, '')}/me`, {
    method: 'PUT',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ displayName }),
  });
  const json = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(json['message'] || json['error'] || `HTTP ${res.status}`));
  }
  return json['profile'] as UserAccountMe['profile'];
}
