'use strict';

const LOOPBACK_ORIGIN_PATTERN = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/;
const ALLOW_ORIGIN = 'access-control-allow-origin';

function isLoopbackOrigin(origin) {
  return typeof origin === 'string' && LOOPBACK_ORIGIN_PATTERN.test(origin);
}

function loopbackOnlyHeaders(baseHeaders, origin) {
  const { [ALLOW_ORIGIN]: openOrigin, ...restrictedHeaders } = baseHeaders;
  if (!isLoopbackOrigin(origin)) return restrictedHeaders;
  return { ...restrictedHeaders, [ALLOW_ORIGIN]: origin, vary: 'origin' };
}

module.exports = { isLoopbackOrigin, loopbackOnlyHeaders };
