'use strict';

const { loadPureScript } = require('./pure-scripts');

const { CITY_GEN_VERSION } = loadPureScript('race/race-track.js', ['CITY_GEN_VERSION']);
const ROOM_HELLO_TYPES = new Set(['create', 'join']);

function staleCityGenReply(hello) {
  if (!ROOM_HELLO_TYPES.has(hello.t) || hello.gen == null || hello.gen === CITY_GEN_VERSION) return null;
  return { t: 'no', r: 'reload', gen: CITY_GEN_VERSION };
}

module.exports = { CITY_GEN_VERSION, staleCityGenReply };
