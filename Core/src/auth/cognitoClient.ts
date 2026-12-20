export interface CognitoAuthConfig {
  readonly region: string;
  readonly clientId: string;
  readonly storageKey: string;
}

export interface CognitoAuthSession {
  readonly idToken: string;
  readonly accessToken: string;
  readonly refreshToken: string | null;
  readonly email: string;
  readonly displayName: string;
  readonly sub: string;
  readonly groups: readonly string[];
  readonly expiresAtMs: number;
}

export type CognitoSignInResult =
  | { readonly status: 'AUTHENTICATED'; readonly session: CognitoAuthSession }
  | { readonly status: 'NEW_PASSWORD_REQUIRED'; readonly sessionToken: string; readonly username: string };

interface CognitoTokensRaw {
  readonly IdToken?: string;
  readonly AccessToken?: string;
  readonly RefreshToken?: string;
  readonly ExpiresIn?: number;
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  const parts = token.split('.');
  const body = parts[1];
  if (!body) throw new Error('Invalid Cognito token format.');
  const b64 = body.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = globalThis.atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
}

function saveStorage(key: string, value: string): void {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

function readStorage(key: string): string | null {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage.getItem(key);
    }
  } catch {
    // Ignore storage restrictions
  }
  return null;
}

function removeStorage(key: string): void {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}

export function createCognitoAuth(config: CognitoAuthConfig) {
  const endpoint = `https://cognito-idp.${config.region}.amazonaws.com/`;

  async function cognitoRequest(target: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-amz-json-1.1',
        'x-amz-target': target,
      },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      const code = String(json['__type'] ?? 'AuthError').split('#').pop();
      const message = String(json['message'] ?? code ?? 'Authentication failed');
      throw new Error(message);
    }
    return json;
  }

  function buildSession(
    emailFallback: string,
    tokens: CognitoTokensRaw,
    existingRefreshToken?: string | null,
  ): CognitoAuthSession {
    if (!tokens.IdToken || !tokens.AccessToken) {
      throw new Error('Cognito did not return valid auth tokens.');
    }
    const claims = decodeJwtPayload(tokens.IdToken);
    const rawGroups = claims['cognito:groups'];
    const groups = Array.isArray(rawGroups)
      ? rawGroups.map(String)
      : typeof rawGroups === 'string'
        ? rawGroups.replace(/^\[|\]$/g, '').split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)
        : [];
    const email = String(claims['email'] ?? emailFallback).trim().toLowerCase();
    const rawName = typeof claims['name'] === 'string' ? claims['name'].trim() : '';
    const displayName = rawName || (email.includes('@') ? email.split('@')[0]! : 'User');
    const expiresInSec = Math.max(60, Number(tokens.ExpiresIn) || 3600);
    const session: CognitoAuthSession = {
      idToken: tokens.IdToken,
      accessToken: tokens.AccessToken,
      refreshToken: tokens.RefreshToken ?? existingRefreshToken ?? null,
      email,
      displayName,
      sub: String(claims['sub'] ?? ''),
      groups,
      expiresAtMs: Date.now() + expiresInSec * 1000,
    };
    saveStorage(config.storageKey, JSON.stringify(session));
    return session;
  }

  return {
    loadSession(): CognitoAuthSession | null {
      const raw = readStorage(config.storageKey);
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw) as Partial<CognitoAuthSession>;
        if (!parsed.idToken || typeof parsed.expiresAtMs !== 'number') return null;
        return {
          idToken: parsed.idToken,
          accessToken: parsed.accessToken ?? '',
          refreshToken: parsed.refreshToken ?? null,
          email: parsed.email ?? '',
          displayName: parsed.displayName ?? parsed.email?.split('@')[0] ?? 'User',
          sub: parsed.sub ?? '',
          groups: Array.isArray(parsed.groups) ? parsed.groups : [],
          expiresAtMs: parsed.expiresAtMs,
        };
      } catch {
        return null;
      }
    },

    clearSession(): void {
      removeStorage(config.storageKey);
    },

    async signIn(email: string, password: string): Promise<CognitoSignInResult> {
      const username = email.trim().toLowerCase();
      if (!username || !password) {
        throw new Error('Enter both your email and password.');
      }
      const json = await cognitoRequest('AWSCognitoIdentityProviderService.InitiateAuth', {
        AuthFlow: 'USER_PASSWORD_AUTH',
        ClientId: config.clientId,
        AuthParameters: {
          USERNAME: username,
          PASSWORD: password,
        },
      });
      if (json['ChallengeName'] === 'NEW_PASSWORD_REQUIRED' && typeof json['Session'] === 'string') {
        return {
          status: 'NEW_PASSWORD_REQUIRED',
          sessionToken: json['Session'],
          username,
        };
      }
      const auth = json['AuthenticationResult'] as CognitoTokensRaw | undefined;
      return { status: 'AUTHENTICATED', session: buildSession(username, auth ?? {}) };
    },

    async completeNewPasswordChallenge(
      username: string,
      sessionToken: string,
      newPassword: string,
    ): Promise<CognitoAuthSession> {
      if (newPassword.length < 8) {
        throw new Error('New password must be at least 8 characters.');
      }
      const json = await cognitoRequest('AWSCognitoIdentityProviderService.RespondToAuthChallenge', {
        ChallengeName: 'NEW_PASSWORD_REQUIRED',
        ClientId: config.clientId,
        Session: sessionToken,
        ChallengeResponses: {
          USERNAME: username.trim().toLowerCase(),
          NEW_PASSWORD: newPassword,
        },
      });
      return buildSession(username, (json['AuthenticationResult'] as CognitoTokensRaw | undefined) ?? {});
    },

    async refreshSession(current: CognitoAuthSession): Promise<CognitoAuthSession> {
      if (!current.refreshToken) {
        throw new Error('Session expired — please sign in again.');
      }
      const json = await cognitoRequest('AWSCognitoIdentityProviderService.InitiateAuth', {
        AuthFlow: 'REFRESH_TOKEN_AUTH',
        ClientId: config.clientId,
        AuthParameters: {
          REFRESH_TOKEN: current.refreshToken,
        },
      });
      return buildSession(
        current.email,
        (json['AuthenticationResult'] as CognitoTokensRaw | undefined) ?? {},
        current.refreshToken,
      );
    },

    async ensureValidIdToken(current: CognitoAuthSession): Promise<{ idToken: string; session: CognitoAuthSession }> {
      if (current.expiresAtMs - Date.now() > 60_000) {
        return { idToken: current.idToken, session: current };
      }
      const refreshed = await this.refreshSession(current);
      return { idToken: refreshed.idToken, session: refreshed };
    },

    async signUp(
      email: string,
      password: string,
      displayName?: string,
    ): Promise<{ readonly username: string; readonly userConfirmed: boolean }> {
      const username = email.trim().toLowerCase();
      if (!username || !username.includes('@')) {
        throw new Error('Enter a valid email address.');
      }
      if (password.length < 8) {
        throw new Error('Password must be at least 8 characters (uppercase, lowercase, number, and symbol).');
      }
      const userAttributes = [{ Name: 'email', Value: username }];
      const trimmedName = displayName?.trim();
      if (trimmedName) {
        userAttributes.push({ Name: 'name', Value: trimmedName.slice(0, 50) });
      }
      const json = await cognitoRequest('AWSCognitoIdentityProviderService.SignUp', {
        ClientId: config.clientId,
        Username: username,
        Password: password,
        UserAttributes: userAttributes,
      });
      return {
        username,
        userConfirmed: Boolean(json['UserConfirmed']),
      };
    },

    async confirmSignUp(username: string, code: string): Promise<void> {
      const trimmedCode = code.trim();
      if (!trimmedCode) {
        throw new Error('Enter the verification code sent to your email.');
      }
      await cognitoRequest('AWSCognitoIdentityProviderService.ConfirmSignUp', {
        ClientId: config.clientId,
        Username: username.trim().toLowerCase(),
        ConfirmationCode: trimmedCode,
      });
    },

    async resendConfirmationCode(username: string): Promise<void> {
      await cognitoRequest('AWSCognitoIdentityProviderService.ResendConfirmationCode', {
        ClientId: config.clientId,
        Username: username.trim().toLowerCase(),
      });
    },

    async forgotPassword(email: string): Promise<void> {
      const username = email.trim().toLowerCase();
      if (!username || !username.includes('@')) {
        throw new Error('Enter your email address first.');
      }
      await cognitoRequest('AWSCognitoIdentityProviderService.ForgotPassword', {
        ClientId: config.clientId,
        Username: username,
      });
    },

    async confirmForgotPassword(email: string, code: string, newPassword: string): Promise<void> {
      const username = email.trim().toLowerCase();
      const trimmedCode = code.trim();
      if (!username || !trimmedCode) {
        throw new Error('Enter your email and the verification code.');
      }
      if (newPassword.length < 8) {
        throw new Error('New password must be at least 8 characters (uppercase, lowercase, number, and symbol).');
      }
      await cognitoRequest('AWSCognitoIdentityProviderService.ConfirmForgotPassword', {
        ClientId: config.clientId,
        Username: username,
        ConfirmationCode: trimmedCode,
        Password: newPassword,
      });
    },
  };
}
