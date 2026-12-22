import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const httpPort = Number(process.env.PORT) || 5173;
const httpsPort = Number(process.env.HTTPS_PORT) || 5443;
const customBonjourHost = 'throwdown.local';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
  '.ico': 'image/x-icon',
};

function getLanAddresses() {
  const nets = os.networkInterfaces();
  let ipv4 = '127.0.0.1';
  let ipv6 = null;
  const order = ['en0', ...Object.keys(nets).filter((n) => n !== 'en0')];
  for (const name of order) {
    for (const net of nets[name] || []) {
      if (net.internal) continue;
      if (net.family === 'IPv4' && ipv4 === '127.0.0.1') {
        ipv4 = net.address;
      }
      if (net.family === 'IPv6' && !net.address.startsWith('fe80:') && !ipv6) {
        ipv6 = net.address;
      }
    }
  }
  return { ipv4, ipv6 };
}

function getBonjourHost() {
  try {
    const localName = execSync('scutil --get LocalHostName', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (localName) return `${localName}.local`;
  } catch {
    // Fallback on non-macOS
  }
  const h = os.hostname().replace(/\.local$/i, '');
  return `${h}.local`;
}

/**
 * Generates an Apple iOS SecTrust / RFC 5280 compliant Local Root CA + Leaf Server Cert:
 * - Root CA has SKI + AKI + CA:TRUE + keyCertSign
 * - Leaf Cert has SKI + AKI(keyid) + CA:FALSE + digitalSignature/keyEncipherment + serverAuth EKU + SANs
 * - Exports DER .cer for clean iOS Profile installation
 */
function ensureAppleCompliantCerts(bonjourHost, ipv4, ipv6) {
  const certDir = path.join(__dirname, '.certs');
  const caKeyPath = path.join(certDir, 'ca-key-v3.pem');
  const caCertPath = path.join(certDir, 'ca-cert-v3.pem');
  const caDerPath = path.join(certDir, 'ca-cert-v3.cer');
  const caExtPath = path.join(certDir, 'ca-ext-v3.cnf');
  const keyPath = path.join(certDir, 'server-key-v3.pem');
  const csrPath = path.join(certDir, 'server-v3.csr');
  const certPath = path.join(certDir, 'server-cert-v3.pem');
  const extPath = path.join(certDir, 'server-ext-v3.cnf');
  const metaPath = path.join(certDir, 'meta-v3.json');

  const expectedMeta = JSON.stringify({ v: 3, bonjourHost, customBonjourHost, ipv4, ipv6 });
  let needsGen =
    !fs.existsSync(caCertPath) ||
    !fs.existsSync(caDerPath) ||
    !fs.existsSync(keyPath) ||
    !fs.existsSync(certPath) ||
    !fs.existsSync(metaPath);

  if (!needsGen) {
    try {
      if (fs.readFileSync(metaPath, 'utf8') !== expectedMeta) needsGen = true;
    } catch {
      needsGen = true;
    }
  }

  if (needsGen) {
    fs.mkdirSync(certDir, { recursive: true });

    // 1. Local Dev Root CA with proper SKI/AKI
    if (!fs.existsSync(caKeyPath) || !fs.existsSync(caCertPath)) {
      fs.writeFileSync(
        caExtPath,
        [
          '[req]',
          'distinguished_name = dn',
          'x509_extensions = v3_ca',
          'prompt = no',
          '[dn]',
          'CN = Latte Art Throwdown Dev Root CA',
          'O = Latte Art Throwdown Local',
          '[v3_ca]',
          'subjectKeyIdentifier = hash',
          'authorityKeyIdentifier = keyid:always,issuer',
          'basicConstraints = critical, CA:TRUE',
          'keyUsage = critical, digitalSignature, cRLSign, keyCertSign',
        ].join('\n') + '\n',
        'utf8'
      );
      execSync(
        `openssl req -x509 -newkey rsa:2048 -sha256 -days 820 -nodes ` +
          `-keyout "${caKeyPath}" -out "${caCertPath}" -config "${caExtPath}"`,
        { stdio: 'pipe' }
      );
      // Export DER format for iOS Safari profile install
      execSync(`openssl x509 -in "${caCertPath}" -outform DER -out "${caDerPath}"`, { stdio: 'pipe' });
    }

    // 2. Leaf Server key + CSR
    execSync(
      `openssl req -newkey rsa:2048 -nodes -keyout "${keyPath}" -out "${csrPath}" ` +
        `-subj "/CN=${bonjourHost}"`,
      { stdio: 'pipe' }
    );

    // 3. Leaf Server extensions (Apple SecTrust compliant: CA:FALSE + SKI + AKI + serverAuth + SANs)
    const sans = [
      `DNS:${bonjourHost}`,
      `DNS:${bonjourHost.toLowerCase()}`,
      `DNS:${customBonjourHost}`,
      'DNS:localhost',
      `IP:${ipv4}`,
      'IP:127.0.0.1',
      'IP:::1',
    ];
    if (ipv6) sans.push(`IP:${ipv6}`);

    fs.writeFileSync(
      extPath,
      [
        'subjectKeyIdentifier = hash',
        'authorityKeyIdentifier = keyid:always,issuer',
        'basicConstraints = critical, CA:FALSE',
        'keyUsage = critical, digitalSignature, keyEncipherment',
        'extendedKeyUsage = serverAuth',
        `subjectAltName = ${sans.join(',')}`,
      ].join('\n') + '\n',
      'utf8'
    );

    // 4. Sign Leaf Cert (365 days < Apple 398-day limit)
    execSync(
      `openssl x509 -req -in "${csrPath}" -CA "${caCertPath}" -CAkey "${caKeyPath}" ` +
        `-CAcreateserial -out "${certPath}" -days 365 -sha256 -extfile "${extPath}"`,
      { stdio: 'pipe' }
    );

    fs.writeFileSync(metaPath, expectedMeta, 'utf8');
  }

  return {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
    caDerPath,
  };
}

let caDerPathGlobal = null;

function handleRequest(req, res) {
  const urlPath = (req.url || '/').split('?')[0];
  const proto = req.socket.encrypted ? 'HTTPS' : 'HTTP';

  if (urlPath === '/' || urlPath === '/index.html' || urlPath === '/ca.crt' || urlPath === '/ca.cer') {
    console.log(`  [${proto}] ${req.socket.remoteAddress} -> ${req.headers.host || ''}${urlPath}`);
  }

  // Binary DER CA cert download for iOS Profile install
  if ((urlPath === '/ca.crt' || urlPath === '/ca.cer') && caDerPathGlobal && fs.existsSync(caDerPathGlobal)) {
    const buf = fs.readFileSync(caDerPathGlobal);
    res.writeHead(200, {
      'Content-Type': 'application/x-x509-ca-cert',
      'Content-Disposition': 'attachment; filename="LatteArtThrowdown-CA.cer"',
      'Content-Length': buf.length,
      'Cache-Control': 'no-store',
    });
    res.end(buf);
    return;
  }

  // Local-only physics benchmark capture: ?bench=1 POSTs its 4x2 contact sheet PNG here for offline review
  if (urlPath === '/__bench' && req.method === 'POST') {
    const remote = req.socket.remoteAddress || '';
    const isLocal = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
    if (!isLocal) {
      res.writeHead(403, { 'Content-Length': 9 });
      res.end('Forbidden');
      return;
    }
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size < 25 * 1024 * 1024) chunks.push(c);
    });
    req.on('end', () => {
      try {
        const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const b64 = String(payload.png || '').replace(/^data:image\/png;base64,/, '');
        const dir = path.join(__dirname, '.bench');
        fs.mkdirSync(dir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        fs.writeFileSync(path.join(dir, 'latest.png'), Buffer.from(b64, 'base64'));
        fs.writeFileSync(path.join(dir, `bench-${stamp}.png`), Buffer.from(b64, 'base64'));
        fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify(payload.meta || {}, null, 2));
        console.log(`  [Bench] Saved contact sheet (${payload.meta?.title || ''})`);
        res.writeHead(200, { 'Content-Length': 2 });
        res.end('ok');
      } catch (err) {
        res.writeHead(400, { 'Content-Length': 11 });
        res.end('Bad Request');
      }
    });
    return;
  }

  const filePath = path.join(__dirname, urlPath === '/' ? 'index.html' : urlPath);
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(__dirname)) {
    res.writeHead(403, { 'Content-Length': 9 });
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    res.writeHead(404, { 'Content-Length': 9 });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(resolved);
  const body = fs.readFileSync(resolved);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function startBonjourAds(ipv4) {
  const children = [];
  if (process.platform !== 'darwin') return children;

  try {
    const proxyHttps = spawn(
      'dns-sd',
      ['-P', 'Latte Art Throwdown', '_https._tcp', 'local', String(httpsPort), customBonjourHost, ipv4, 'path=/'],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    proxyHttps.stdout.on('data', (d) => {
      const line = d.toString().trim();
      if (line.includes('registered and active')) console.log(`  [Bonjour] ${line}`);
    });
    proxyHttps.on('error', () => {});
    children.push(proxyHttps);
  } catch {}

  const cleanup = () => {
    for (const c of children) {
      try {
        c.kill('SIGTERM');
      } catch {}
    }
  };
  process.on('exit', cleanup);
  process.on('SIGINT', () => {
    cleanup();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(0);
  });
  return children;
}

const { ipv4, ipv6 } = getLanAddresses();
const bonjourHost = getBonjourHost();

const httpServer = http.createServer(handleRequest);
let httpsServer = null;
try {
  const creds = ensureAppleCompliantCerts(bonjourHost, ipv4, ipv6);
  caDerPathGlobal = creds.caDerPath;
  httpsServer = https.createServer({ key: creds.key, cert: creds.cert }, handleRequest);
  httpsServer.on('tlsClientError', (err, sock) => {
    console.log(`  [HTTPS TLS] ${sock?.remoteAddress || '?'} (SNI=${sock?.servername || '?'}): ${err.message}`);
  });
} catch (err) {
  console.warn(`Warning: Could not create HTTPS server (${err.message}). Running HTTP only.`);
}

httpServer.listen({ port: httpPort, host: '::', ipv6Only: false }, () => {
  console.log(`\n  ☕ Latte Art Throwdown (Dual-Stack + iOS SecTrust CA v3)`);
  console.log(`  ──────────────────────────────────────────────────────────`);
  console.log(`  HTTP (Bonjour):           http://${bonjourHost}:${httpPort}`);
  console.log(`  HTTPS (Mac Bonjour):      https://${bonjourHost}:${httpsPort}`);
  console.log(`  HTTPS (Custom Bonjour):   https://${customBonjourHost}:${httpsPort}`);
  console.log(`  HTTPS (LAN IP):           https://${ipv4}:${httpsPort}`);
  console.log(`  CA Profile (DER):         http://${bonjourHost}:${httpPort}/ca.cer`);
  console.log(`  ──────────────────────────────────────────────────────────\n`);
  if (httpsServer) {
    httpsServer.listen({ port: httpsPort, host: '::', ipv6Only: false }, () => {
      startBonjourAds(ipv4);
    });
  }
});
