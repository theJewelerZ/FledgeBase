// cli-test.mjs
// Tiny Allyabase healthcheck over Node (no browser / CORS issues)

import * as secp from '@noble/secp256k1';
import fetch from 'node-fetch';
import crypto from 'node:crypto';

// Fix: Noble requires hash functions to be registered manually in Node

secp.utils.sha256 = (...msgs) =>
  crypto.createHash("sha256")
        .update(Buffer.concat(msgs.map(m => Buffer.from(m))))
        .digest();

secp.utils.hmacSha256Sync = (key, ...msgs) =>
  crypto.createHmac("sha256", Buffer.from(key))
        .update(Buffer.concat(msgs.map(m => Buffer.from(m))))
        .digest();


// ---------- CONFIG ----------
const HOST = 'https://base.thefledge.com';

const SERVICES = {
  continuebee: { port: 2999, method: 'PUT', path: '/user/create',        type: 'body_put'   },
  julia:       { port: 3000, method: 'POST', path: '/magic/spell/joinup', type: 'magic_joinup' },
  pref:        { port: 3002, method: 'PUT', path: '/user/create',        type: 'body_put'   },
  bdo:         { port: 3003, method: 'PUT', path: '/user/create',        type: 'body_put'   },
  joan:        { port: 3004, method: 'PUT', path: '/user/create',        type: 'body_put'   },
  addie:       { port: 3005, method: 'PUT', path: '/user/create',        type: 'body_put'   },
  fount:       { port: 3006, method: 'PUT', path: '/user/create',        type: 'body_put'   },
  dolores:     { port: 3007, method: 'GET', path: '/canimus/feeds',      type: 'public_get' },
  covenant:    { port: 3011, method: 'GET', path: '/health',             type: 'public_get' },
  sanora:      { port: 7243, method: 'GET', path: '/products/base',      type: 'public_get' },
  aretha:      { port: 7277, method: 'PUT', path: '/user/create',        type: 'body_put'   },
  minnie:      { port: 2525, method: 'MANUAL', path: 'SMTP',             type: 'manual'     }
};

// ---------- HELPERS ----------
const toHex = (buf) => Buffer.from(buf).toString('hex');
const fromHex = (hex) => new Uint8Array(Buffer.from(hex, 'hex'));

const sessionless = {
  async generateKeys() {
    // Use Node crypto instead of noble's utils.randomPrivateKey
    const priv = crypto.randomBytes(32); // 32 bytes
    const pub = await secp.getPublicKey(new Uint8Array(priv));
    return {
      privateKey: toHex(priv),
      pubKey: toHex(pub),
    };
  },

  async sign(message, privateKeyHex) {
    const msgBytes = new TextEncoder().encode(message);
    const msgHash = crypto.createHash('sha256').update(msgBytes).digest();
    const privBytes = fromHex(privateKeyHex);
    const sig = await secp.schnorr.sign(msgHash, privBytes);
    return toHex(sig);
  }
};

function log(line = '') {
  console.log(line);
}

async function testService(name, keys) {
  const svc = SERVICES[name];

  if (svc.type === 'manual') {
    log(`- ${name.padEnd(11)} : [MANUAL]  (SMTP / non-HTTP, skipping)`);
    return;
  }

  const url = `${HOST}/${svc.port}${svc.path}`;
  const ts = Date.now().toString();

  /** @type {import('node-fetch').RequestInit} */
  let options = {
    method: svc.method,
    headers: {},
  };

  try {
    if (svc.type === 'body_put') {
      // Same pattern you’ve been using: timestamp + pubKey
      const msg = ts + keys.pubKey;
      const sig = await sessionless.sign(msg, keys.privateKey);
      options.method = 'PUT';
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify({
        timestamp: ts,
        pubKey: keys.pubKey,
        signature: sig,
      });
    } else if (svc.type === 'magic_joinup') {
      // Julia magic spell /joinup – this may 404 or 403 if not wired yet
      const msg = ts + keys.pubKey;
      const sig = await sessionless.sign(msg, keys.privateKey);
      options.method = 'POST';
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify({
        caster: {
          timestamp: ts,
          pubKey: keys.pubKey,
          signature: sig,
        },
        payload: {}
      });
    } else if (svc.type === 'public_get') {
      options.method = 'GET';
    }

    const res = await fetch(url, options);
    let bodyText = '';
    try {
      bodyText = await res.text();
    } catch {}

    const shortBody = bodyText.slice(0, 120).replace(/\s+/g, ' ');

    if (res.ok) {
      log(`- ${name.padEnd(11)} : [OK ${res.status}]  ${shortBody || ''}`);
    } else if (res.status === 401 || res.status === 403) {
      log(`- ${name.padEnd(11)} : [AUTH ${res.status}]  ${shortBody}`);
    } else {
      log(`- ${name.padEnd(11)} : [ERR ${res.status}]  ${shortBody}`);
    }
  } catch (err) {
    log(`- ${name.padEnd(11)} : [NETWORK ERROR] ${err.message}`);
  }
}

(async () => {
  log('==============================');
  log(' Allyabase Tiny CLI Healthcheck');
  log(` Host: ${HOST}`);
  log('==============================\n');

  const keys = await sessionless.generateKeys();
  log(`Generated pubKey: ${keys.pubKey.slice(0, 32)}...\n`);

  for (const name of Object.keys(SERVICES)) {
    await testService(name, keys);
  }

  log('\nDone.');
})();
