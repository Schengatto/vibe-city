import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-arenas-'));
const ARENAS_FILE = path.join(TMP, 'arenas.json');
process.env.ARENAS_FILE = ARENAS_FILE;

function loadFresh() {
  const modulePath = require.resolve('./arenas.js');
  delete require.cache[modulePath];
  return require(modulePath);
}
const idOf = index => index.toString(36).padStart(12, '0');
const entryOf = (index, ownerKey, now) => ({
  id: idOf(index), json: `{"n":${index}}`, name: `Arena ${index}`, size: 'S', ownerKey, now,
});

let arenas = loadFresh();

console.log('# eviction of stale arenas');
{
  const DAY_MS = 24 * 60 * 60 * 1000;
  const NOW = 100 * DAY_MS;
  const fillStore = (createdOf, ownerOf = index => `owner-${index}`) => {
    arenas._reset();
    for (let index = 0; index < arenas.MAX_ARENAS; index++) arenas.publish(entryOf(index, ownerOf(index), createdOf(index)));
  };
  const captureLogs = action => {
    const original = console.log;
    const lines = [];
    console.log = (...parts) => lines.push(parts.join(' '));
    try { return { result: action(), lines }; } finally { console.log = original; }
  };

  fillStore(index => NOW - 31 * DAY_MS - (arenas.MAX_ARENAS - index));
  ok(arenas.capacityError('new', NOW) === null, 'full store with stale arenas has room');
  ok(arenas.capacityError('new') === 'store_full', 'without a clock nothing is evictable');
  ok(arenas.list(100).length === 100 && arenas.lookup(idOf(0)) !== null, 'capacityError alone evicts nothing');
  const evicting = captureLogs(() => arenas.publish(entryOf(5000, 'new', NOW)));
  ok(evicting.result.ok === true, 'publish into a full store succeeds when an arena is stale');
  ok(arenas.lookup(idOf(0)) === null, 'the oldest stale arena was evicted');
  arenas.flush();
  const persisted = JSON.parse(fs.readFileSync(ARENAS_FILE, 'utf8')).arenas;
  ok(!(idOf(0) in persisted) && idOf(5000) in persisted && Object.keys(persisted).length === arenas.MAX_ARENAS, 'eviction is persisted');
  ok(arenas.lookup(idOf(1)) !== null && arenas.lookup(idOf(5000)) !== null, 'only one arena was evicted, the new one is stored');
  ok(evicting.lines.some(line => line.includes('[arenas] evicted') && line.includes(idOf(0)) && line.includes(new Date(NOW - 31 * DAY_MS - arenas.MAX_ARENAS).toISOString())), 'eviction is logged with id and created date');
  ok(arenas.capacityError('another', NOW) === null, 'more stale arenas remain evictable');

  fillStore(index => NOW - 29 * DAY_MS - index);
  ok(arenas.capacityError('new', NOW) === 'store_full', 'recent arenas are not evictable');
  const refusedRecent = arenas.publish(entryOf(5000, 'new', NOW));
  ok(refusedRecent.ok === false && refusedRecent.error === 'store_full', 'publish keeps store_full when none is old enough');
  ok(arenas.lookup(idOf(0)) !== null, 'nothing evicted when none qualifies');

  arenas._reset();
  fs.writeFileSync(ARENAS_FILE, JSON.stringify({
    v: 1,
    arenas: Object.fromEntries(Array.from({ length: arenas.MAX_ARENAS }, (_, index) => [idOf(index), {
      json: '{}', name: 'N', size: 'S', plays: 1, created: 1, tokenHash: 'a'.repeat(64), ownerKey: `owner-${index}`,
    }])),
  }));
  arenas = loadFresh();
  ok(arenas.capacityError('new', NOW) === 'store_full', 'old arenas that were played are not evictable');
  ok(arenas.publish(entryOf(5000, 'new', NOW)).error === 'store_full', 'publish keeps store_full when old arenas were played');

  fillStore(index => NOW - 40 * DAY_MS - index, index => (index < arenas.MAX_ARENAS_PER_OWNER ? 'owner-a' : `owner-${index}`));
  ok(arenas.capacityError('owner-a', NOW) === 'owner_full', 'owner cap is reported before eviction');
  const ownerRefused = captureLogs(() => arenas.publish(entryOf(5000, 'owner-a', NOW)));
  ok(ownerRefused.result.ok === false && ownerRefused.result.error === 'owner_full', 'owner_full publish is refused');
  ok(arenas.list(100).length === 100 && arenas.lookup(idOf(arenas.MAX_ARENAS - 1)) !== null, 'owner_full publish evicts nothing');
  ok(!ownerRefused.lines.some(line => line.includes('evicted')), 'owner_full publish logs no eviction');
  arenas._reset();
  fs.rmSync(ARENAS_FILE, { force: true });
}

console.log('# eviction helper');
{
  const { findEvictableId, EVICTION_MIN_AGE_MS } = require('./arena-eviction.js');
  const NOW = 10 * EVICTION_MIN_AGE_MS;
  const entry = (plays, created) => ({ plays, created });
  const store = new Map([
    ['played', entry(3, 1)],
    ['recent', entry(0, NOW - EVICTION_MIN_AGE_MS + 1)],
    ['boundary', entry(0, NOW - EVICTION_MIN_AGE_MS)],
    ['newer', entry(0, 500)],
    ['oldest', entry(0, 100)],
  ]);
  ok(findEvictableId(store, NOW) === 'oldest', 'picks the oldest arena with no plays older than 30 days');
  store.delete('oldest'); store.delete('newer');
  ok(findEvictableId(store, NOW) === null, 'played, recent and exactly 30 day old arenas are kept');
  ok(findEvictableId(new Map([['stale', entry(0, 1)]]), undefined) === null, 'no clock means nothing is evictable');
  ok(findEvictableId(new Map(), NOW) === null, 'empty store has nothing to evict');
}

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
