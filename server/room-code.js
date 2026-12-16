'use strict';

module.exports = { roomCodeAllowed };

const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,12}$/;
const ISLAND_CODE_PREFIX = 'I';

function roomCodeAllowed(code) {
  return ROOM_CODE_PATTERN.test(code) && code.charAt(0) !== ISLAND_CODE_PREFIX;
}
