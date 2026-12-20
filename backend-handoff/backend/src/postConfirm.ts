export interface PostConfirmationEvent {
  readonly triggerSource?: string;
  readonly userPoolId?: string;
  readonly userName?: string;
  readonly callerContext?: {
    readonly clientId?: string;
  };
}

/**
 * Automatically places newly confirmed Cognito signups into `organizer` (when
 * registered through an Organizer app client) or `participant` (when registered
 * through an Attendee/User app client). Multi-tenant event ownership (`ownerSub`)
 * ensures organizers only ever access or control their own events.
 */
export async function handler(event: PostConfirmationEvent): Promise<PostConfirmationEvent> {
  if (event.triggerSource !== 'PostConfirmation_ConfirmSignUp') {
    return event;
  }
  const userPoolId = event.userPoolId?.trim();
  const username = event.userName?.trim();
  if (!userPoolId || !username) {
    return event;
  }

  const clientId = event.callerContext?.clientId?.trim() ?? '';
  const organizerClientId = process.env['ORGANIZER_CLIENT_ID']?.trim() ?? '';
  const groupName = organizerClientId && clientId === organizerClientId ? 'organizer' : 'participant';

  const { CognitoIdentityProviderClient, AdminAddUserToGroupCommand } = await import(
    '@aws-sdk/client-cognito-identity-provider'
  );
  const cognito = new CognitoIdentityProviderClient({});
  await cognito.send(
    new AdminAddUserToGroupCommand({
      UserPoolId: userPoolId,
      Username: username,
      GroupName: groupName,
    }),
  );

  return event;
}
