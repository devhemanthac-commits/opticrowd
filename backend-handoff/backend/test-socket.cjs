const { defaultProvider } = require('@aws-sdk/credential-provider-node');
const { SignatureV4 } = require('@smithy/signature-v4');
const { HttpRequest } = require('@smithy/protocol-http');
const { Sha256 } = require('@aws-crypto/sha256-js');
const WebSocket = require('ws');
const host = 'wibyq9zgf3.execute-api.ap-southeast-2.amazonaws.com';
const url = `wss://${host}/dev`;
async function main() {
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.on('unexpected-response', (_, response) => response.statusCode === 403 ? resolve() : reject(new Error(`Unexpected unsigned status ${response.statusCode}`)));
    ws.on('open', () => { ws.close(); reject(new Error('Unsigned connection succeeded')); });
    ws.on('error', reject);
  });
  console.log('Unsigned connection rejected with 403');
  const signer = new SignatureV4({ credentials: defaultProvider({ profile: 'opticrowd' }), region: 'ap-southeast-2', service: 'execute-api', sha256: Sha256 });
  const request = await signer.sign(new HttpRequest({ protocol: 'https:', hostname: host, method: 'GET', path: '/dev', headers: { host } }));
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers: request.headers });
    const timer = setTimeout(() => { ws.terminate(); reject(new Error('WebSocket test timed out')); }, 10000);
    ws.on('open', () => ws.send(JSON.stringify({ action: 'ping' })));
    ws.on('message', data => { clearTimeout(timer); if (data.toString() !== '{"action":"pong"}') return reject(new Error('Unexpected response')); console.log('Authenticated ping returned pong'); ws.close(); resolve(); });
    ws.on('error', error => { clearTimeout(timer); reject(error); });
  });
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
