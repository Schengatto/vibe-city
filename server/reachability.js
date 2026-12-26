'use strict';

const { REACHABLE_GAP_MS } = require('./server-config');
const { now } = require('./server-util');

function restartReachability(player, at = now()) {
  player.heardAt = at;
  player.heardSince = at;
}
function noteHeard(player, at = now()) {
  if (at - player.heardAt > REACHABLE_GAP_MS) player.heardSince = at;
  player.heardAt = at;
}
function reachableFor(player, durationMs, at = now()) {
  return at - player.heardAt <= REACHABLE_GAP_MS && at - player.heardSince >= durationMs;
}

module.exports = { restartReachability, noteHeard, reachableFor };
