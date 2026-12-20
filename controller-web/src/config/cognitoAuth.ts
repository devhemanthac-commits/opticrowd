import {
  createCognitoAuth,
  type CognitoAuthSession,
  type CognitoSignInResult,
} from '../../../Core/src/index.ts';
import { CONTROLLER_AWS_CONFIG } from './awsClient';

export type CognitoSession = CognitoAuthSession;
export type SignInResult = CognitoSignInResult;

const organizerCognitoAuth = createCognitoAuth({
  region: CONTROLLER_AWS_CONFIG.region,
  clientId: CONTROLLER_AWS_CONFIG.cognitoClientId,
  storageKey: 'opticrowd_cognito_session_v1',
});

export function loadStoredSession(): CognitoSession | null {
  return organizerCognitoAuth.loadSession();
}

export function clearStoredSession(): void {
  organizerCognitoAuth.clearSession();
}

export function signInWithCognito(email: string, password: string): Promise<SignInResult> {
  return organizerCognitoAuth.signIn(email, password);
}

export function completeNewPasswordChallenge(
  username: string,
  sessionToken: string,
  newPassword: string,
): Promise<CognitoSession> {
  return organizerCognitoAuth.completeNewPasswordChallenge(username, sessionToken, newPassword);
}

export function refreshCognitoSession(current: CognitoSession): Promise<CognitoSession> {
  return organizerCognitoAuth.refreshSession(current);
}

export function signUpWithCognito(
  email: string,
  password: string,
  displayName?: string,
): Promise<{ readonly username: string; readonly userConfirmed: boolean }> {
  return organizerCognitoAuth.signUp(email, password, displayName);
}

export function confirmSignUpWithCognito(username: string, code: string): Promise<void> {
  return organizerCognitoAuth.confirmSignUp(username, code);
}

export function resendConfirmationCode(username: string): Promise<void> {
  return organizerCognitoAuth.resendConfirmationCode(username);
}

export function forgotPasswordWithCognito(email: string): Promise<void> {
  return organizerCognitoAuth.forgotPassword(email);
}

export function confirmForgotPasswordWithCognito(
  email: string,
  code: string,
  newPassword: string,
): Promise<void> {
  return organizerCognitoAuth.confirmForgotPassword(email, code, newPassword);
}
