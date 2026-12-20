import { describe, expect, it } from 'vitest';
import type { APIGatewayProxyEventV2, APIGatewayProxyWebsocketEventV2, Context } from 'aws-lambda';
import { handler as http } from '../src/http.ts';
import { handler as socket } from '../src/socket.ts';
const ctx = {} as Context;
describe('API test handlers', () => {
  it('reports HTTP connectivity', async () => {
    expect(await http({} as APIGatewayProxyEventV2, ctx, () => {})).toMatchObject({ statusCode: 200, body: '{"status":"healthy"}' });
  });
  it.each(['$connect', '$disconnect', 'ping'])('handles %s', async (routeKey) => {
    const result = await socket({ requestContext: { routeKey } } as APIGatewayProxyWebsocketEventV2, ctx, () => {});
    expect(result).toMatchObject(routeKey === 'ping' ? { statusCode: 200, body: '{"action":"pong"}' } : { statusCode: 200 });
  });
});
