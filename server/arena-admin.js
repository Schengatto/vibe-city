'use strict';

const crypto = require('node:crypto');

const MIN_ADMIN_TOKEN_LENGTH = 32;

const log = (...parts) => console.log(new Date().toISOString(), '[arena-admin]', ...parts);

function digestOf(token) { return crypto.createHash('sha256').update(token).digest(); }

function resolveAdminDigest(configured) {
  if (typeof configured === 'string' && configured.length >= MIN_ADMIN_TOKEN_LENGTH) return digestOf(configured);
  log('ARENA_ADMIN_TOKEN missing or shorter than 32 chars: operator delete disabled');
  return null;
}

let adminDigest = resolveAdminDigest(process.env.ARENA_ADMIN_TOKEN);

function isAdminToken(token) {
  if (!adminDigest || typeof token !== 'string') return false;
  return crypto.timingSafeEqual(digestOf(token), adminDigest);
}
function _setAdminToken(configured) { adminDigest = resolveAdminDigest(configured); }

module.exports = { isAdminToken, _setAdminToken, MIN_ADMIN_TOKEN_LENGTH };
