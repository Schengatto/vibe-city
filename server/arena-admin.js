'use strict';

const crypto = require('node:crypto');

const MIN_ADMIN_TOKEN_LENGTH = 32;
const WHITESPACE = /\s/;

const log = (...parts) => console.log(new Date().toISOString(), '[arena-admin]', ...parts);

function digestOf(token) { return crypto.createHash('sha256').update(token).digest(); }

function resolveAdminDigest(configured) {
  const usable = typeof configured === 'string' && configured.length >= MIN_ADMIN_TOKEN_LENGTH && !WHITESPACE.test(configured);
  if (usable) return digestOf(configured);
  log('ARENA_ADMIN_TOKEN missing, shorter than 32 chars or containing whitespace: operator delete disabled');
  return null;
}

let adminDigest = resolveAdminDigest(process.env.ARENA_ADMIN_TOKEN);

function isAdminToken(token) {
  if (!adminDigest || typeof token !== 'string') return false;
  return crypto.timingSafeEqual(digestOf(token), adminDigest);
}
function _setAdminToken(configured) { adminDigest = resolveAdminDigest(configured); }

module.exports = { isAdminToken, _setAdminToken, MIN_ADMIN_TOKEN_LENGTH };
