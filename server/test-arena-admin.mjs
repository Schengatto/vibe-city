import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

console.log('# operator token helper');
{
  const admin = require('./arena-admin.js');
  const adminToken = 'operator-token-0123456789abcdefghijklmn';
  const silently = action => {
    const original = console.log;
    console.log = () => {};
    try { action(); } finally { console.log = original; }
  };
  ok(admin.isAdminToken(adminToken) === false, 'operator path starts disabled without ARENA_ADMIN_TOKEN');
  silently(() => admin._setAdminToken(adminToken));
  ok(admin.isAdminToken(adminToken) === true, 'configured token matches');
  ok(admin.isAdminToken(adminToken.slice(1)) === false && admin.isAdminToken(`${adminToken}x`) === false, 'tokens of another length do not match');
  ok(admin.isAdminToken(adminToken.replace('0', '1')) === false, 'same length wrong token does not match');
  ok(admin.isAdminToken(undefined) === false && admin.isAdminToken(42) === false && admin.isAdminToken('') === false, 'non string and empty tokens do not match');
  const warned = [];
  const original = console.log;
  console.log = (...parts) => warned.push(parts.join(' '));
  admin._setAdminToken('x'.repeat(admin.MIN_ADMIN_TOKEN_LENGTH - 1));
  console.log = original;
  ok(admin.isAdminToken('x'.repeat(admin.MIN_ADMIN_TOKEN_LENGTH - 1)) === false, 'token shorter than 32 chars disables the path');
  ok(warned.some(line => line.includes('ARENA_ADMIN_TOKEN')), 'a disabled path logs a warning');
  const whitespaceTokens = [`${adminToken}\r`, `${adminToken}\n`, ` ${adminToken}`, `${adminToken.slice(0, 10)} ${adminToken.slice(10)}`];
  for (const whitespaceToken of whitespaceTokens) {
    const whitespaceWarned = [];
    console.log = (...parts) => whitespaceWarned.push(parts.join(' '));
    admin._setAdminToken(whitespaceToken);
    console.log = original;
    ok(admin.isAdminToken(whitespaceToken) === false && admin.isAdminToken(adminToken) === false, `configured token with whitespace ${JSON.stringify(whitespaceToken.slice(-2))} disables the path`);
    ok(whitespaceWarned.some(line => line.includes('ARENA_ADMIN_TOKEN')), 'a whitespace token logs the warning');
  }
  silently(() => admin._setAdminToken('x'.repeat(admin.MIN_ADMIN_TOKEN_LENGTH)));
  ok(admin.isAdminToken('x'.repeat(admin.MIN_ADMIN_TOKEN_LENGTH)) === true, 'token of exactly 32 chars is accepted');
  const crypto = require('node:crypto');
  const timingCalls = [];
  const originalCompare = crypto.timingSafeEqual;
  crypto.timingSafeEqual = (left, right) => { timingCalls.push([left.length, right.length]); return originalCompare(left, right); };
  admin.isAdminToken('short');
  crypto.timingSafeEqual = originalCompare;
  ok(timingCalls.length === 1 && timingCalls[0][0] === 32 && timingCalls[0][1] === 32, 'compares equal-length sha256 digests with timingSafeEqual');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
