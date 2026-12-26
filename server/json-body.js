'use strict';

const MAX_JSON_CONTAINERS = 8192;
const OPENING_BRACKET = '['.charCodeAt(0);
const OPENING_BRACE = '{'.charCodeAt(0);

function hasTooManyContainers(buffer) {
  let containers = 0;
  for (let index = 0; index < buffer.length; index++) {
    const byte = buffer[index];
    if (byte === OPENING_BRACKET || byte === OPENING_BRACE) containers++;
  }
  return containers > MAX_JSON_CONTAINERS;
}

function parseJsonObject(buffer) {
  if (hasTooManyContainers(buffer)) return { error: 'bad_request' };
  try {
    const body = JSON.parse(buffer.toString('utf8'));
    return body && typeof body === 'object' && !Array.isArray(body) ? { body } : { error: 'bad_request' };
  } catch {
    return { error: 'bad_request' };
  }
}

function readJsonBody(req, { maxBodyBytes, timeoutMs }) {
  return new Promise(resolve => {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return resolve({ error: 'unsupported_type' });
    if (Number(req.headers['content-length']) > maxBodyBytes) return resolve({ error: 'too_large' });
    const chunks = [];
    let receivedBytes = 0, settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => finish({ error: 'timeout' }), timeoutMs);
    req.on('data', chunk => {
      if (settled) return;
      receivedBytes += chunk.length;
      if (receivedBytes > maxBodyBytes) finish({ error: 'too_large' });
      else chunks.push(chunk);
    });
    req.on('error', () => finish({ error: 'bad_request' }));
    req.on('end', () => { if (!settled) finish(parseJsonObject(Buffer.concat(chunks))); });
  });
}

module.exports = { readJsonBody, MAX_JSON_CONTAINERS };
