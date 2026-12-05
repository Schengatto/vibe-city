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
const readFile = () => JSON.parse(fs.readFileSync(ARENAS_FILE, 'utf8'));
const idOf = index => index.toString(36).padStart(12, '0');
const entryOf = (index, ownerKey, now) => ({
  id: idOf(index), json: `{"n":${index}}`, name: `Arena ${index}`, size: 'S', ownerKey, now,
});
const badFiles = () => fs.readdirSync(TMP).filter(name => name.startsWith('arenas.json.bad-'));

let arenas = loadFresh();

console.log('# publish, lookup, list');
{
  const first = arenas.publish(entryOf(1, 'owner-a', 1000));
  ok(first.ok === true && typeof first.token === 'string' && first.token.length >= 32, 'publish returns a token');
  const found = arenas.lookup(idOf(1));
  ok(found && found.json === '{"n":1}' && found.name === 'Arena 1' && found.size === 'S', 'lookup returns the json, name and size');
  ok(found.plays === 0 && found.created === 1000, 'plays start at 0 and created is the now argument');
  ok(arenas.lookup('zzzzzzzzzzzz') === null, 'unknown id looks up as null');
  arenas.publish(entryOf(2, 'owner-a', 3000));
  arenas.publish(entryOf(3, 'owner-b', 2000));
  const listed = arenas.list();
  ok(listed.map(item => item.id).join() === [idOf(2), idOf(3), idOf(1)].join(), 'list is newest first');
  ok(listed.every(item => !('tokenHash' in item) && !('ownerKey' in item) && !('json' in item)), 'list hides tokenHash, ownerKey and json');
  ok(arenas.list(1).length === 1, 'list honours the limit');
  ok(arenas.list(0).length === 1 && arenas.list(-5).length === 1, 'limit is clamped up to 1');
  ok(arenas.list('x').length === 3, 'non numeric limit falls back to the default');
}

console.log('# duplicate id');
{
  const again = arenas.publish(entryOf(1, 'owner-c', 5000));
  ok(again.ok === false && again.error === 'exists', 'same id twice returns exists');
  ok(arenas.lookup(idOf(1)).created === 1000, 'the stored arena is untouched');
}

console.log('# remove');
{
  arenas._reset();
  const { token } = arenas.publish(entryOf(10, 'owner-a', 1));
  ok(arenas.remove(idOf(10), 'wrong-token') === 'bad_token', 'wrong token refused');
  ok(arenas.remove(idOf(10), token.slice(1)) === 'bad_token', 'wrong length token refused');
  ok(arenas.remove(idOf(10), undefined) === 'bad_token' && arenas.remove(idOf(10), 42) === 'bad_token', 'non string token refused');
  ok(arenas.lookup(idOf(10)) !== null, 'arena survives bad tokens');
  ok(arenas.remove(idOf(10), token) === 'deleted', 'right token deletes');
  ok(arenas.lookup(idOf(10)) === null, 'deleted arena is gone');
  ok(arenas.remove('zzzzzzzzzzzz', token) === 'not_found', 'unknown id is not_found');
  ok(arenas.remove(idOf(10), token) === 'not_found', 'second delete is not_found');
}

console.log('# capacity');
{
  arenas._reset();
  ok(arenas.capacityError('owner-a') === null, 'empty store has room');
  for (let index = 0; index < arenas.MAX_ARENAS_PER_OWNER; index++) {
    ok(arenas.publish(entryOf(index, 'owner-a', index)).ok, `owner publish ${index + 1}`);
  }
  ok(arenas.capacityError('owner-a') === 'owner_full', 'owner at the cap is owner_full');
  const refused = arenas.publish(entryOf(500, 'owner-a', 9));
  ok(refused.ok === false && refused.error === 'owner_full', 'publish refused with owner_full');
  ok(arenas.capacityError('owner-b') === null, 'other owner still has room');
  arenas._reset();
  for (let index = 0; index < arenas.MAX_ARENAS; index++) arenas.publish(entryOf(index, `owner-${index}`, index));
  ok(arenas.list(100).length === 100, 'list never exceeds 100');
  ok(arenas.capacityError('new') === 'store_full', 'full store is store_full');
  const full = arenas.publish(entryOf(5000, 'new', 1));
  ok(full.ok === false && full.error === 'store_full', 'publish refused with store_full');
}

console.log('# persistence');
{
  arenas._reset();
  const { token } = arenas.publish(entryOf(20, 'owner-a', 77));
  arenas.flush();
  const raw = fs.readFileSync(ARENAS_FILE, 'utf8');
  ok(!raw.includes(token), 'the file never contains the plain token');
  const stored = readFile();
  ok(stored.v === 1 && /^[0-9a-f]{64}$/.test(stored.arenas[idOf(20)].tokenHash), 'file holds v and the sha256 token hash');
  ok(!fs.existsSync(ARENAS_FILE + '.tmp'), 'no tmp file left behind');
  arenas = loadFresh();
  ok(arenas.lookup(idOf(20)).created === 77, 'arena survives a restart');
  ok(arenas.recordPlay(idOf(20)) && !arenas.recordPlay(idOf(21)), 'recordPlay counts a known arena and ignores an unknown one');
  arenas.flush();
  ok(readFile().arenas[idOf(20)].plays === 1 && loadFresh().lookup(idOf(20)).plays === 1, 'plays are persisted');
  ok(arenas.remove(idOf(20), 'nope') === 'bad_token', 'token still checked after restart');
  ok(arenas.remove(idOf(20), token) === 'deleted', 'token still works after restart');
  arenas.flush();
  ok(Object.keys(readFile().arenas).length === 0, 'deletion is persisted');
}

console.log('# corrupt file');
{
  const quarantineScenarios = [
    ['corrupt file', '{nope'],
    ['file without arenas object', JSON.stringify({ v: 1 })],
    ['file whose arenas is an array', JSON.stringify({ v: 1, arenas: [] })],
    ['file whose arenas is a string', JSON.stringify({ v: 1, arenas: 'x' })],
  ];
  for (const [label, content] of quarantineScenarios) {
    for (const name of badFiles()) fs.rmSync(path.join(TMP, name));
    fs.writeFileSync(ARENAS_FILE, content);
    arenas = loadFresh();
    ok(arenas.list().length === 0, `${label} loads as empty`);
    ok(badFiles().length === 1, `${label} is quarantined`);
  }
}

console.log('# bad entries are skipped');
{
  const good = index => ({
    json: '{}', name: 'N', size: 'S', plays: 0, created: index,
    tokenHash: 'a'.repeat(64), ownerKey: 'o',
  });
  for (const name of badFiles()) fs.rmSync(path.join(TMP, name));
  fs.writeFileSync(ARENAS_FILE, JSON.stringify({
    v: 1,
    arenas: {
      [idOf(1)]: good(1),
      [idOf(2)]: { ...good(2), tokenHash: 'x' },
      [idOf(3)]: good(3),
      BADID: good(4),
      [idOf(5)]: { ...good(5), json: 'x'.repeat(16385) },
      [idOf(6)]: { ...good(6), plays: 'many' },
      [idOf(7)]: { ...good(7), ownerKey: 7 },
      [idOf(8)]: null,
    },
  }));
  arenas = loadFresh();
  ok(arenas.list().map(item => item.id).sort().join() === [idOf(1), idOf(3)].join(), 'only the two good entries load');
  ok(badFiles().length === 0, 'a file with bad entries is not quarantined');
}

console.log('# save failure keeps the store in memory');
{
  arenas._reset();
  fs.rmSync(ARENAS_FILE, { force: true });
  const originalWrite = fs.writeFileSync;
  fs.writeFileSync = () => { throw new Error('disk full'); };
  arenas.publish(entryOf(30, 'owner-a', 1));
  arenas.flush();
  fs.writeFileSync = originalWrite;
  ok(arenas.lookup(idOf(30)) !== null, 'arena stays readable after a failed save');
  ok(!fs.existsSync(ARENAS_FILE), 'nothing was written');
}

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
