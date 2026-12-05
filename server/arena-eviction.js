'use strict';

const EVICTION_MIN_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function findEvictableId(arenas, now) {
  if (!Number.isFinite(now)) return null;
  const cutoff = now - EVICTION_MIN_AGE_MS;
  let oldestId = null;
  let oldestCreated = Infinity;
  for (const [id, stored] of arenas) {
    const evictable = stored.plays === 0 && stored.created < cutoff && stored.created < oldestCreated;
    if (!evictable) continue;
    oldestId = id;
    oldestCreated = stored.created;
  }
  return oldestId;
}

module.exports = { findEvictableId, EVICTION_MIN_AGE_MS };
