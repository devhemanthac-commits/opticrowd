import {
  AwsBackendAdapter,
  DEFAULT_AWS_DEV_CONFIG,
  type OptiCrowdAwsConfig,
} from '../../../Core/src/index.ts';

export const CONTROLLER_AWS_CONFIG: OptiCrowdAwsConfig = {
  ...DEFAULT_AWS_DEV_CONFIG,
  region: import.meta.env.VITE_AWS_REGION || DEFAULT_AWS_DEV_CONFIG.region,
  httpApiBaseUrl: import.meta.env.VITE_HTTP_API_BASE_URL || DEFAULT_AWS_DEV_CONFIG.httpApiBaseUrl,
  websocketUrl: import.meta.env.VITE_WEBSOCKET_URL || DEFAULT_AWS_DEV_CONFIG.websocketUrl,
  cognitoUserPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID || DEFAULT_AWS_DEV_CONFIG.cognitoUserPoolId,
  cognitoClientId: import.meta.env.VITE_COGNITO_CLIENT_ID || DEFAULT_AWS_DEV_CONFIG.cognitoClientId,
  dynamoDbTableName: import.meta.env.VITE_DYNAMODB_TABLE_NAME || DEFAULT_AWS_DEV_CONFIG.dynamoDbTableName,
  assetsBucketName: import.meta.env.VITE_ASSETS_BUCKET_NAME || DEFAULT_AWS_DEV_CONFIG.assetsBucketName,
  bedrockModelId: import.meta.env.VITE_BEDROCK_MODEL_ID || DEFAULT_AWS_DEV_CONFIG.bedrockModelId,
};

export const awsHealthAdapter = new AwsBackendAdapter({
  config: CONTROLLER_AWS_CONFIG,
  timeoutMs: 6000,
});
