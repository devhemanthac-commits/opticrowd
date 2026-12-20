import type { APIGatewayProxyWebsocketHandlerV2 } from 'aws-lambda';

export const handler: APIGatewayProxyWebsocketHandlerV2 = async (event) => {
  if (event.requestContext.routeKey === 'ping') {
    return { statusCode: 200, body: JSON.stringify({ action: 'pong' }) };
  }
  return { statusCode: 200 };
};
