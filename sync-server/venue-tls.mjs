import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { X509Certificate } from 'node:crypto';

// The public leaf is carried in the organizer's Android QR. Keep the key in
// memory only. A restart deliberately requires scanning the new venue QR.
export function venueTLS(address) {
  const gitSSL = 'C:/Program Files/Git/usr/bin/openssl.exe';
  const binary = process.platform === 'win32' && existsSync(gitSSL) ? gitSSL : 'openssl';
  const result = spawnSync(binary, [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
    '-nodes', '-keyout', '-', '-out', '-', '-days', '7', '-subj', '/CN=OptiCrowd',
    '-addext', 'subjectAltName=IP:' + address, '-addext', 'basicConstraints=critical,CA:FALSE',
    '-addext', 'extendedKeyUsage=serverAuth',
  ], { encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) throw new Error('Install OpenSSL or Git for Windows to enable Android Wi-Fi pairing.');
  const key = result.stdout.match(/-----BEGIN PRIVATE KEY-----[\s\S]+?-----END PRIVATE KEY-----/)?.[0];
  const cert = result.stdout.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)?.[0];
  if (!key || !cert) throw new Error('Could not initialize Android Wi-Fi pairing.');
  return { key, cert, publicLeaf: new X509Certificate(cert).raw.toString('base64') };
}
