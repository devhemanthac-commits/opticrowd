// Minimal ambient declarations for AWS SDK v3 packages pre-bundled in the
// Node.js 24 AWS Lambda runtime. Keeps package-lock.json untouched while
// allowing strict `tsc --noEmit` and esbuild External bundling.
declare module '@aws-sdk/client-dynamodb' {
  export class DynamoDBClient {
    constructor(config?: Record<string, unknown>);
  }
}

declare module '@aws-sdk/lib-dynamodb' {
  export interface DynamoDBDocumentClient {
    send(command: unknown): Promise<Record<string, unknown>>;
  }
  export const DynamoDBDocumentClient: {
    from(
      client: unknown,
      translateConfig?: Record<string, unknown>,
    ): DynamoDBDocumentClient;
  };
  export class GetCommand { constructor(input: Record<string, unknown>); }
  export class PutCommand { constructor(input: Record<string, unknown>); }
  export class DeleteCommand { constructor(input: Record<string, unknown>); }
  export class QueryCommand { constructor(input: Record<string, unknown>); }
  export class ScanCommand { constructor(input: Record<string, unknown>); }
  export class TransactWriteCommand { constructor(input: Record<string, unknown>); }
  export class UpdateCommand { constructor(input: Record<string, unknown>); }
}

declare module '@aws-sdk/client-cognito-identity-provider' {
  export class CognitoIdentityProviderClient {
    constructor(config?: Record<string, unknown>);
    send(command: unknown): Promise<Record<string, unknown>>;
  }
  export class AdminAddUserToGroupCommand {
    constructor(input: { UserPoolId: string; Username: string; GroupName: string });
  }
}
