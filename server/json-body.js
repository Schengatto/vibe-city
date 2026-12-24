'use strict';

function parseJsonObject(text) {
  try {
    const body = JSON.parse(text);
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
    req.on('end', () => { if (!settled) finish(parseJsonObject(Buffer.concat(chunks).toString('utf8'))); });
  });
}

module.exports = { readJsonBody };
