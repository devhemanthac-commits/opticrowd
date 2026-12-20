// Trusted Wi-Fi venue host. Only the loopback listener can act as organizer.
import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { venueTLS } from './venue-tls.mjs';
import { networkInterfaces, homedir } from 'node:os';
import { resolve, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createSyncServer } from './server.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const mime = { '.webmanifest': 'application/manifest+json', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };

export function createVenue({ address, controllerPort = 5180, phonePort = 5181, dataDir, tls }) {
  const phoneHost = address + ':' + phonePort;
  const controllerHost = '127.0.0.1:' + controllerPort;
  const metadata = dataDir && join(dataDir, 'events.json');
  const { handleRequest, organizerToken } = createSyncServer({
    organizerToken: randomBytes(32).toString('hex'),
    seedDefault: false,
    savedEvents: metadata && existsSync(metadata) ? JSON.parse(readFileSync(metadata, 'utf8')) : [],
    onEventsChanged(events) {
      if (!metadata) return;
      mkdirSync(dataDir, { recursive: true });
      writeFileSync(metadata + '.tmp', JSON.stringify(events), { mode: 0o600 });
      renameSync(metadata + '.tmp', metadata);
    },
  });

  function listener(organizer) {
    const host = organizer ? controllerHost : phoneHost;
    return createServer(async (req, res) => {
      const reject = (code) => { res.writeHead(code); res.end(); };
      if (req.headers.host !== host || !req.url.startsWith('/')) return reject(403);
      const path = req.url.split('?')[0];
      if (path.startsWith('/api/')) {
        if (req.headers.origin && req.headers.origin !== 'http://' + host) return reject(403);
        if (organizer) {
          // A cross-origin page cannot supply this header without a successful preflight.
          if (req.headers['x-opticrowd-console'] !== '1' || req.method === 'OPTIONS' ||
              (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) return reject(403);
          req.headers.authorization = 'Bearer ' + organizerToken;
        }
        req.url = req.url.slice(4);
        return handleRequest(req, res);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return reject(405);
      const scanner = !organizer && path.startsWith('/scanner/');
      const app = organizer ? 'controller-web' : scanner ? 'camera-web' : 'design';
      const relative = scanner ? path.slice('/scanner'.length) : path;
      const html = relative === '/' || relative === '/index.html';
      if (!html && relative !== '/manifest.webmanifest' && !/^\/(assets|images)\/[a-zA-Z0-9_.-]+$/.test(relative)) return reject(404);
      const type = html ? 'text/html; charset=utf-8' : mime[extname(relative)];
      if (!type) return reject(404);
      try {
        let body = await readFile(join(project, app, 'dist', html ? 'index.html' : relative));
        if (html) body = body.toString().replace('<head>',
          '<head><meta name="opticrowd-venue" content="http://' + phoneHost + '">' +
          (tls && organizer ? '<meta name="opticrowd-leaf" content="' + tls.publicLeaf + '">' : ''));
        res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store',
          'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff' });
        res.end(body);
      } catch { reject(404); }
    });
  }
  const android = tls && createSecureServer({ key: tls.key, cert: tls.cert }, (req, res) => {
    if (req.headers.host !== address + ':5182' || req.headers.origin) {
      res.writeHead(403).end();
      return;
    }
    return handleRequest(req, res);
  });
  return { controller: listener(true), phones: listener(false), android };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const candidates = Object.entries(networkInterfaces())
    .sort(([a], [b]) => Number(/Wi-?Fi/i.test(b)) - Number(/Wi-?Fi/i.test(a)))
    .flatMap(([, entries]) => entries)
    .filter(i => !i.internal && i.family === 'IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address));
  const address = candidates.find(i => !process.env.OPTICROWD_LAN_IP || i.address === process.env.OPTICROWD_LAN_IP)?.address;
  if (!address) throw new Error('Connect this computer to private Wi-Fi before starting OptiCrowd.');
  for (const app of ['design', 'camera-web', 'controller-web']) {
    if (!existsSync(join(project, app, 'dist', 'index.html'))) throw new Error('Build ' + app + ' first.');
  }
  const dataDir = join(process.env.LOCALAPPDATA || homedir(), 'OptiCrowd', 'venue');
  let tls;
  try { tls = venueTLS(address); }
  catch (err) { console.warn(err.message, 'Browser joining is still available.'); }
  const { controller, phones, android } = createVenue({ address, dataDir, tls });
  android?.listen(5182, address, () => console.log('Android pairing enabled on port 5182'));
  phones.listen(5181, address, () => console.log('Phone join page http://' + address + ':5181/'));
  controller.listen(5180, '127.0.0.1', () => console.log('Controller http://127.0.0.1:5180/'));
}
